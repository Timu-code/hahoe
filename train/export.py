"""Export a model the way Hahoe ships it, so the eval and the page can load it.

ONNX with the inputs input_ids and attention_mask and the output logits (opset 14), weights
quantized to uint8 with dynamic quantization, as in the shipped onnx/model_quantized.onnx.

    python train/export.py train/out/run1/best hahoe/run1
writes apps/web/public/models/hahoe/run1/ (ignored by git), which the eval loads with
    HAHOE_MODEL=hahoe/run1 npm run eval:kdpii -- valid
The full-precision ONNX stays next to the checkpoint, in train/out/.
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

ROOT = Path(__file__).resolve().parent.parent
MODELS = ROOT / "apps" / "web" / "public" / "models"
DATA = ROOT / "train" / "out" / "data"


class Logits(torch.nn.Module):
    """The model with only the two inputs and the one output transformers.js uses"""

    def __init__(self, model):
        super().__init__()
        self.model = model

    def forward(self, input_ids, attention_mask):
        return self.model(input_ids=input_ids, attention_mask=attention_mask).logits


def agreement(model, path: Path, rows: list[dict]) -> float:
    """Share of tokens where the quantized ONNX picks the same label as the PyTorch model"""
    session = ort.InferenceSession(str(path))
    same = total = 0
    with torch.no_grad():
        for r in rows:
            ids = np.array([r["input_ids"]], dtype=np.int64)
            mask = np.ones_like(ids)
            want = model(input_ids=torch.from_numpy(ids), attention_mask=torch.from_numpy(mask)).logits.argmax(-1).numpy()
            got = session.run(None, {"input_ids": ids, "attention_mask": mask})[0].argmax(-1)
            same += int((want == got).sum())
            total += want.size
    return same / total


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("src", help="checkpoint folder (config.json, model.safetensors, tokenizer)")
    ap.add_argument("name", help="folder name under apps/web/public/models/, such as hahoe/run1")
    args = ap.parse_args()

    src = Path(args.src)
    out = MODELS / args.name
    (out / "onnx").mkdir(parents=True, exist_ok=True)
    # Eager attention, softmax(QK^T / sqrt(d))V, gives the same graph as the original model's ONNX. The SDPA graph
    # that newer transformers exports quantizes about as well (99.15% of tokens kept against 99.17%) but
    # carries twice the Gather and shape ops.
    model = AutoModelForTokenClassification.from_pretrained(src, attn_implementation="eager").eval()
    tok = AutoTokenizer.from_pretrained(src)

    fp32 = src.parent / f"{src.name}.onnx"
    sample = tok(["홍길동 고객님(010-1234-5678)께서 환불을 요청하셨습니다."], return_tensors="pt")
    axes = {0: "batch", 1: "seq"}
    torch.onnx.export(
        Logits(model),
        (sample["input_ids"], sample["attention_mask"]),
        str(fp32),
        input_names=["input_ids", "attention_mask"],
        output_names=["logits"],
        dynamic_axes={"input_ids": axes, "attention_mask": axes, "logits": axes},
        opset_version=14,
        dynamo=False,
    )
    q8 = out / "onnx" / "model_quantized.onnx"
    quantize_dynamic(str(fp32), str(q8), weight_type=QuantType.QUInt8, per_channel=False, reduce_range=False)
    for name in ("config.json", "tokenizer.json", "tokenizer_config.json"):
        shutil.copy(src / name, out / name)

    # torch.onnx.export leaves the model in training mode, which would put dropout into the reference
    model.eval()
    with open(DATA / "valid-kdpii.jsonl", encoding="utf-8") as f:
        rows = [json.loads(line) for _, line in zip(range(200), f)]
    print(f"{q8} {q8.stat().st_size / 1e6:.1f}MB, same label as PyTorch on {agreement(model, q8, rows):.2%} of KDPII valid tokens")


if __name__ == "__main__":
    main()
