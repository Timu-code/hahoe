"""Export a model the way Hahoe ships it, so the eval and the page can load it.

ONNX with the inputs input_ids and attention_mask, and token_type_ids for a model that is told how
words are written (common.py), and the output logits (opset 14). Weights quantized to uint8 with
dynamic quantization, as in the shipped onnx/model_quantized.onnx.

    python train/export.py train/out/run1/best hahoe/run1
writes apps/web/public/models/hahoe/run1/ (ignored by git), which the eval loads with
    HAHOE_MODEL=hahoe/run1 npm run eval:kdpii -- valid
The full-precision ONNX stays next to the checkpoint, in train/out/.

    python train/export.py train/out/en/run1/best hahoe/en1 --valid VALID.jsonl --pack TRAIN.jsonl
packs the weights into 4 bits instead (pack.py), chosen on some windows of the training.
"""

import argparse
import json
import shutil
from pathlib import Path

import numpy as np
import onnxruntime as ort
import torch
from onnxruntime.quantization import QuantType, quantize_dynamic
from transformers import AutoModelForTokenClassification, AutoTokenizer

from pack import pack, windows

ROOT = Path(__file__).resolve().parent.parent
MODELS = ROOT / "apps" / "web" / "public" / "models"
DATA = ROOT / "train" / "out" / "data"


class Logits(torch.nn.Module):
    """The model with only the inputs and the one output transformers.js uses"""

    def __init__(self, model):
        super().__init__()
        self.model = model

    def forward(self, input_ids, attention_mask, token_type_ids=None):
        return self.model(input_ids=input_ids, attention_mask=attention_mask, token_type_ids=token_type_ids).logits


def agreement(model, path: Path, rows: list[dict]) -> tuple[float, float]:
    """Share of tokens where the quantized ONNX picks the same label as the PyTorch model: of all, and of those it gives a kind"""
    session = ort.InferenceSession(str(path))
    same, total, nothing = [0, 0], [0, 0], model.config.label2id["O"]
    with torch.no_grad():
        for r in rows:
            given = {k: np.array([r[k]], dtype=np.int64) for k in ("input_ids", "token_type_ids") if k in r}
            given["attention_mask"] = np.ones_like(given["input_ids"])
            want = model(**{k: torch.from_numpy(x) for k, x in given.items()}).logits.argmax(-1).numpy()
            got = session.run(None, given)[0].argmax(-1)
            for i, where in enumerate((want == want, want != nothing)):
                same[i] += int((want == got)[where].sum())
                total[i] += int(where.sum())
    return same[0] / total[0], same[1] / max(1, total[1])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("src", help="checkpoint folder (config.json, model.safetensors, tokenizer)")
    ap.add_argument("name", help="folder name under apps/web/public/models/, such as hahoe/run1")
    ap.add_argument("--valid", default=str(DATA / "valid-kdpii.jsonl"), help="windows to compare the two models on, cut with the tokenizer of this model")
    ap.add_argument("--pack", metavar="WINDOWS", help="training windows to choose weights of 4 bits on, cut with the tokenizer of this model")
    args = ap.parse_args()

    src = Path(args.src)
    out = MODELS / args.name
    (out / "onnx").mkdir(parents=True, exist_ok=True)
    # Eager attention, softmax(QK^T / sqrt(d))V, gives the same graph as the original model's ONNX. The SDPA graph
    # that newer transformers exports quantizes about as well (99.15% of tokens kept against 99.17%) but
    # carries twice the Gather and shape ops.
    model = AutoModelForTokenClassification.from_pretrained(src, attn_implementation="eager", dtype=torch.float32).eval()
    tok = AutoTokenizer.from_pretrained(src)
    if args.valid == ap.get_default("valid") and "B-RRN" not in model.config.label2id:
        raise SystemExit("--valid is needed: the windows used without it are Korean")

    fp32 = src.parent / f"{src.name}.onnx"
    sample = tok(["홍길동 고객님(010-1234-5678)께서 환불을 요청하셨습니다."], return_tensors="pt")
    given = {k: sample[k] for k in ("input_ids", "attention_mask")}
    if model.config.type_vocab_size > 2:
        given["token_type_ids"] = torch.zeros_like(sample["input_ids"])
    axes = {0: "batch", 1: "seq"}
    torch.onnx.export(
        Logits(model),
        tuple(given.values()),
        str(fp32),
        input_names=list(given),
        output_names=["logits"],
        dynamic_axes={k: axes for k in (*given, "logits")},
        opset_version=14,
        dynamo=False,
    )
    # torch.onnx.export leaves the model in training mode, which would put dropout into the reference
    model.eval()
    small = out / "onnx" / "model_quantized.onnx"
    if args.pack:
        pack(fp32, small, model, windows(args.pack, 400))
    else:
        quantize_dynamic(str(fp32), str(small), weight_type=QuantType.QUInt8, per_channel=False, reduce_range=False)
    for name in ("config.json", "tokenizer.json", "tokenizer_config.json"):
        shutil.copy(src / name, out / name)

    with open(args.valid, encoding="utf-8") as f:
        rows = [json.loads(line) for _, line in zip(range(200), f)]
    every, kinds = agreement(model, small, rows)
    print(f"{small} {small.stat().st_size / 1e6:.1f}MB, same label as PyTorch on {every:.2%} of the tokens of {Path(args.valid).name}, and on {kinds:.2%} of those with a kind")


if __name__ == "__main__":
    main()
