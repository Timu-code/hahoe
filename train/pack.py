"""Pack the weights of a model into 4 bits each, which about halves its download.

They take 4 bits in the file only. ONNX Runtime unpacks them to 8 bits once, while it loads the model, so it runs as fast
as one with 8 bits. Its own 4-bit operation (MatMulNBits) needs about twice the time in WebAssembly.

Rounding each weight by itself loses names. The values are chosen one after the other instead, and what each of them is
off by is made up for in the weights that are still open, so that every layer says about the same of real text as before
(GPTQ, https://arxiv.org/abs/2210.17323).

export.py --pack uses this.
"""

import json
import random
import tempfile
from pathlib import Path

import numpy as np
import onnx
import onnx.version_converter
import torch
from onnx import TensorProto, helper, numpy_helper
from onnxruntime.quantization import QuantType, quantize_dynamic

TOP = 15  # the largest value of 4 bits
BLOCK = 128  # numbers of a word vector that share a scale


def windows(path: str, count: int) -> list[dict]:
    """Some of the training windows, the same ones each time"""
    with open(path, encoding="utf-8") as f:
        picked = random.Random(3).sample(range(sum(1 for _ in f)), count)
    rows, wanted = {}, set(picked)
    with open(path, encoding="utf-8") as f:
        for i, line in enumerate(f):
            if i in wanted:
                rows[i] = json.loads(line)
    return [rows[i] for i in picked]


def nibbles(values: np.ndarray) -> bytes:
    """Two values to a byte, the first in its lower half"""
    flat = np.pad(values.reshape(-1), (0, values.size % 2))
    return (flat[0::2] | (flat[1::2] << 4)).tobytes()


def packed(name: str, values: np.ndarray) -> onnx.TensorProto:
    return helper.make_tensor(name, TensorProto.UINT4, values.shape, nibbles(values), raw=True)


def rounded(w: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """The 4-bit values of a matrix, with a scale and a zero point for each column. The scale is the best of 40, as cutting off the farthest weights often pays."""
    low, high = np.minimum(w.min(0), 0), np.maximum(w.max(0), 0)
    best = None
    for share in np.linspace(1.0, 0.35, 40):
        scale = np.maximum((high - low) * share / TOP, 1e-9)
        zero = np.clip(np.round(-low * share / scale), 0, TOP)
        values = np.clip(np.round(w / scale) + zero, 0, TOP)
        now = ((((values - zero) * scale - w) ** 2).sum(0), values, scale, zero)
        best = now if best is None else tuple(np.where(now[0] < best[0], a, b) for a, b in zip(now, best))
    _, values, scale, zero = best
    return values.astype(np.uint8), scale.astype(np.float32), zero.astype(np.uint8)


def chosen(model: torch.nn.Module, rows: list[dict]) -> dict[str, tuple]:
    """For each linear layer the values, scales and zero points of its weights, with a column for each output as in ONNX"""
    layers = {name: m for name, m in model.named_modules() if isinstance(m, torch.nn.Linear)}
    seen = dict.fromkeys(layers, 0)

    def watch(name):
        def hook(_, given, __):
            x = given[0].reshape(-1, given[0].shape[-1])
            seen[name] = seen[name] + x.T @ x
        return hook

    hooks = [m.register_forward_hook(watch(name)) for name, m in layers.items()]
    tokens = 0
    with torch.no_grad():
        for r in rows:
            given = {k: torch.tensor([r[k]]) for k in ("input_ids", "token_type_ids") if k in r}
            model(**given, attention_mask=torch.ones_like(given["input_ids"]))
            tokens += len(r["input_ids"])
    for h in hooks:
        h.remove()

    out, off = {}, [0.0, 0.0]
    for name, m in layers.items():
        weight = m.weight.data  # a row for each output
        plain, scale, zero = rounded(weight.numpy().T)
        s, z = torch.from_numpy(scale).double(), torch.from_numpy(zero.astype(np.float64))
        hessian = seen[name] / tokens
        values = one_by_one(weight, hessian, s, z)
        for i, v in enumerate((torch.from_numpy(plain.T.astype(np.float64)), values)):
            d = ((v - z[:, None]) * s[:, None] - weight).float()
            off[i] += ((d @ hessian) * d).sum().item()
        out[name] = (values.numpy().T.astype(np.uint8), scale, zero)
    print(f"{len(out)} matrices packed on {tokens} tokens, squared error of what the layers say {off[0]:.1f} by rounding, {off[1]:.1f} now")
    return out


def one_by_one(weight: torch.Tensor, hessian: torch.Tensor, scale: torch.Tensor, zero: torch.Tensor) -> torch.Tensor:
    """The values of a layer, the weights that matter most first"""
    size = len(hessian)
    unused = torch.diag(hessian) == 0
    h = hessian.clone()
    h[unused, unused] = 1
    w = weight.clone()
    w[:, unused] = 0
    h = h + torch.eye(size) * 0.01 * torch.diag(h).mean()
    order = torch.argsort(torch.diag(h), descending=True)
    w, h = w[:, order].double(), h[order][:, order].double()
    inverse = torch.linalg.cholesky(torch.cholesky_inverse(torch.linalg.cholesky(h)), upper=True)
    values = torch.zeros_like(w)
    for i in range(size):
        values[:, i] = torch.clamp(torch.round(w[:, i] / scale) + zero, 0, TOP)
        off = (w[:, i] - (values[:, i] - zero) * scale) / inverse[i, i]
        w[:, i:] -= torch.outer(off, inverse[i, i:])
    return values[:, torch.argsort(order)]


def pack(full: Path, out: Path, model: torch.nn.Module, rows: list[dict]) -> None:
    """Write the ONNX model `full`, which was exported from `model`, with 4-bit weights to `out`"""
    layers = chosen(model, rows)
    weights = {name: m.weight.data.numpy().T for name, m in model.named_modules() if name in layers}
    # 4-bit values are known since opset 21
    graph = onnx.version_converter.convert_version(onnx.load(full), 21)
    matrices = {t.name: numpy_helper.to_array(t) for t in graph.graph.initializer if len(t.dims) == 2}
    with tempfile.TemporaryDirectory() as folder:
        onnx.save(graph, Path(folder) / "full.onnx")
        quantize_dynamic(Path(folder) / "full.onnx", Path(folder) / "8.onnx", op_types_to_quantize=["MatMul"], weight_type=QuantType.QUInt8, per_channel=True)
        graph = onnx.load(Path(folder) / "8.onnx")
    g = graph.graph
    known = {t.name: t for t in g.initializer}
    unpack = []
    for name, matrix in matrices.items():
        if f"{name}_quantized" not in known:
            continue
        layer = next((k for k, w in weights.items() if w.shape == matrix.shape and np.array_equal(w, matrix)), None)
        if layer is None:
            raise SystemExit(f"{name} of {full} is no layer of the model")
        values, scale, zero = layers[layer]
        known[f"{name}_scale"].CopyFrom(numpy_helper.from_array(scale, f"{name}_scale"))
        known[f"{name}_zero_point"].CopyFrom(numpy_helper.from_array(zero, f"{name}_zero_point"))
        known[f"{name}_quantized"].CopyFrom(packed(f"{name}_4", values))
        unpack.append(helper.make_node("Cast", [f"{name}_4"], [f"{name}_quantized"], name=f"{name}_unpack", to=TensorProto.UINT8))
    for node in reversed(unpack):
        g.node.insert(0, node)

    # The vectors of the words are only looked up. ONNX Runtime has an operation that unpacks those it needs.
    for i, node in enumerate(list(g.node)):
        table = matrices.get(node.input[0]) if node.op_type == "Gather" else None
        if table is None or len(table) < 100:
            continue
        name, (words, size) = node.input[0], table.shape
        values, scale, zero = rounded(table.astype(np.float32).reshape(-1, BLOCK).T)
        g.initializer.extend([
            packed(f"{name}_4", values.T.reshape(words, size)),
            numpy_helper.from_array(scale.reshape(words, -1), f"{name}_scale"),
            packed(f"{name}_zero", zero.reshape(words, -1)),
        ])
        g.node.remove(node)
        g.node.insert(i, helper.make_node(
            "GatherBlockQuantized", [f"{name}_4", node.input[1], f"{name}_scale", f"{name}_zero"], list(node.output),
            name=f"{node.name}_4", domain="com.microsoft", gather_axis=0, quantize_axis=1, block_size=BLOCK,
        ))

    used = {i for n in g.node for i in n.input}
    kept = [t for t in g.initializer if t.name in used]
    del g.initializer[:]
    g.initializer.extend(kept)
    if not any(o.domain == "com.microsoft" for o in graph.opset_import):
        graph.opset_import.append(helper.make_opsetid("com.microsoft", 1))
    graph.ir_version = max(graph.ir_version, 10)
    onnx.save(graph, out)
