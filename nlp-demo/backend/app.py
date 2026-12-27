"""Backend klasifikasi sentimen tweet untuk dasbor NLP.

Memuat model Hugging Face hasil fine-tuning bila tersedia (bisa berganti
antara IndoBERT dan NusaBERT), menyajikan frontend statis, dan menyediakan
/health + /predict.

Jalankan dari root proyek:
    uvicorn backend.app:app --host 127.0.0.1 --port 8000
"""
from __future__ import annotations

import gc
import html
import os
import re
import threading
import time
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

ROOT = Path(__file__).resolve().parent.parent
FRONTEND_DIR = ROOT / "frontend"

# Nama model -> folder bobot. Bisa ditimpa lewat env var.
MODEL_DIRS: Dict[str, str] = {
    "indobert": os.getenv("MODEL_ID", str(ROOT / "models" / "indobert-p1-sentiment")),
    "nusabert": os.getenv("MODEL_NUSA_ID", str(ROOT / "models" / "nusabert-sentiment")),
}
DEFAULT_MODEL = os.getenv("DEFAULT_MODEL", "indobert")

# Label internal model -> label tampilan
DISPLAY = {"negative": "Negatif", "neutral": "Netral", "positive": "Positif"}

app = FastAPI(title="Klasifikasi Sentimen API", version="1.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------------------
# Pra-pemrosesan (harus identik dengan notebook pelatihan)
# ---------------------------------------------------------------------------
def cleaning_tweet_indobert_p1(teks: str) -> str:
    if not isinstance(teks, str):
        return ""
    teks = html.unescape(teks)
    teks = re.sub(r"\bRT\b\s*:?", " ", teks, flags=re.IGNORECASE)
    teks = re.sub(r"https?://\S+|www\.\S+", " ", teks)
    teks = re.sub(r"@\w+", " ", teks)
    teks = re.sub(r"\S+@\S+", " ", teks)
    teks = re.sub(r"<[^>]+>", " ", teks)
    teks = re.sub(r"#(\w+)", r"\1", teks)
    teks = teks.lower()
    teks = re.sub(r"[^a-z0-9\s!?.,'-]", " ", teks)
    teks = re.sub(r"([!?.,])\1{2,}", r"\1\1", teks)
    teks = re.sub(r"(.)\1{2,}", r"\1\1", teks)
    teks = re.sub(r"\s+", " ", teks)
    return teks.strip()


# ---------------------------------------------------------------------------
# Registry model: satu model di memori, bisa berganti saat diminta
# ---------------------------------------------------------------------------
class ModelRegistry:
    """Memuat model sesuai permintaan dan membuang model lama saat berganti.

    Hanya satu model berada di memori pada satu waktu supaya aman di host
    ber-RAM kecil. mode == "hf" bila bobot berhasil dimuat, "demo" bila tidak.
    """

    LEXICON: Dict[str, List[str]] = {
        "positive": ["bagus", "mantap", "keren", "hebat", "suka", "senang", "cinta", "lucu", "puas", "setuju", "bangga", "terbaik", "cantik", "ganteng", "sehat", "selamat", "dukung", "wkwk", "gemas"],
        "negative": ["jelek", "buruk", "benci", "marah", "kecewa", "korup", "bohong", "gagal", "sedih", "kasar", "parah", "bodoh", "salah", "tipu", "rusak", "takut", "capek", "payah", "goblok", "anjir"],
    }

    def __init__(self, dirs: Dict[str, str], default: str) -> None:
        self.dirs = dict(dirs)
        self.default = default if default in self.dirs else next(iter(self.dirs))
        self.current: Optional[str] = None
        self.pipeline = None
        self.session = None
        self.tokenizer = None
        self.input_names: List[str] = []
        self.mode = "demo"
        self.labels: List[str] = []
        self.load_error: Optional[str] = None
        self._lock = threading.Lock()

    def available(self) -> Dict[str, Dict[str, Any]]:
        return {k: {"path": v, "exists": Path(v).is_dir()} for k, v in self.dirs.items()}

    def _onnx_files(self, key: str) -> List[Path]:
        """Cari berkas .onnx di folder model (model.onnx atau *.onnx lain)."""
        d = Path(self.dirs[key])
        if not d.is_dir():
            return []
        return sorted(d.glob("*.onnx"))

    def _load_onnx(self, key: str) -> bool:
        """Muat model ONNX + tokenizer. True bila berhasil."""
        files = self._onnx_files(key)
        if not files:
            return False
        import json as _json
        import onnxruntime as ort  # type: ignore
        from tokenizers import Tokenizer  # type: ignore

        path = files[0]
        sess_opts = ort.SessionOptions()
        # Satu thread agar aman di host ber-RAM kecil dan tidak berebut CPU.
        sess_opts.intra_op_num_threads = 1
        sess_opts.inter_op_num_threads = 1
        sess_opts.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
        self.session = ort.InferenceSession(str(path), sess_opts, providers=["CPUExecutionProvider"])
        self.input_names = [i.name for i in self.session.get_inputs()]

        cfg = {}
        cfg_path = Path(self.dirs[key]) / "config.json"
        if cfg_path.exists():
            cfg = _json.loads(cfg_path.read_text(encoding="utf-8"))
        id2label = cfg.get("id2label") or {}
        max_len = int(cfg.get("max_position_embeddings") or 512)

        tok_json = Path(self.dirs[key]) / "tokenizer.json"
        if tok_json.exists():
            tok = Tokenizer.from_file(str(tok_json))
        else:
            from transformers import AutoTokenizer  # type: ignore
            tok = AutoTokenizer.from_pretrained(self.dirs[key], use_fast=True)
        tok.enable_truncation(max_length=min(128, max_len))
        # Tanpa padding: inferensi selalu satu sekuens (batch=1).
        self.tokenizer = tok

        if id2label:
            self.labels = [str(id2label[str(i)] if str(i) in id2label else id2label[i]) for i in sorted(id2label, key=lambda x: int(x))]
        self.mode = "onnx"
        return True

    def _predict_onnx(self, text: str) -> List[Dict[str, Any]]:
        import numpy as np  # type: ignore
        enc = self.tokenizer.encode(text)
        ids = np.array([enc.ids], dtype=np.int64)
        mask = np.array([enc.attention_mask], dtype=np.int64)
        feed = {}
        for n in self.input_names:
            if n == "input_ids":
                feed[n] = ids
            elif n == "attention_mask":
                feed[n] = mask
            elif n == "token_type_ids":
                feed[n] = np.zeros_like(ids)
            else:
                feed[n] = ids.astype(np.int64)
        logits = self.session.run(None, feed)[0][0]
        logits = logits - logits.max()
        ex = np.exp(logits)
        probs = ex / ex.sum()
        labels = self.labels or [str(i) for i in range(len(probs))]
        return [{"label": labels[i] if i < len(labels) else str(i), "score": float(p)} for i, p in enumerate(probs)]

    def _load(self, key: str) -> None:
        # Lepas model sebelumnya dulu agar RAM tidak menumpuk.
        self.pipeline = None
        self.session = None
        self.tokenizer = None
        self.labels = []
        gc.collect()
        self.load_error = None
        try:
            if self._load_onnx(key):
                self.current = key
                return
        except Exception as exc:  # onnxruntime/tokenizers gagal
            self.session = None
            self.tokenizer = None
            self.load_error = f"onnx {type(exc).__name__}: {exc}"[:300]
        try:
            from transformers import pipeline  # type: ignore

            self.pipeline = pipeline(
                "text-classification",
                model=self.dirs[key],
                tokenizer=self.dirs[key],
                top_k=None,
                truncation=True,
                max_length=128,
            )
            cfg = getattr(self.pipeline.model, "config", None)
            id2label = getattr(cfg, "id2label", {}) or {}
            self.labels = [str(id2label[i]) for i in sorted(id2label)]
            self.mode = "hf"
        except Exception as exc:  # ImportError, OSError, folder tidak ada, dsb.
            self.pipeline = None
            self.mode = "demo"
            self.load_error = f"{type(exc).__name__}: {exc}"[:300]
        self.current = key

    def _demo(self, text: str) -> Dict[str, Any]:
        low = text.lower()
        hits = {label: [w for w in words if w in low] for label, words in self.LEXICON.items()}
        raw = {
            "negative": 1.0 + 2.0 * len(hits["negative"]),
            "neutral": 1.0,
            "positive": 1.0 + 2.0 * len(hits["positive"]),
        }
        total = sum(raw.values())
        probs = [{"label": k, "score": v / total} for k, v in raw.items()]
        top = max(probs, key=lambda x: x["score"])
        return {"probs": probs, "keywords": hits.get(top["label"], [])}

    def predict(self, text: str, key: Optional[str] = None) -> Dict[str, Any]:
        key = key if key in self.dirs else self.default
        with self._lock:
            if self.current != key:
                self._load(key)
            clean = cleaning_tweet_indobert_p1(text)
            if self.mode == "onnx" and self.session is not None:
                probs = self._predict_onnx(clean or text)
                return {"probs": probs, "keywords": []}
            if self.mode == "hf" and self.pipeline is not None:
                out = self.pipeline(clean or text)[0]  # list of {label, score}
                probs = [{"label": str(o["label"]), "score": float(o["score"])} for o in out]
                return {"probs": probs, "keywords": []}
            return self._demo(clean or text)


registry = ModelRegistry(MODEL_DIRS, DEFAULT_MODEL)


# ---------------------------------------------------------------------------
# Skema & endpoint
# ---------------------------------------------------------------------------
class PredictIn(BaseModel):
    text: str = Field(min_length=1, max_length=5000)
    model: Optional[str] = None


@app.get("/health")
def health() -> Dict[str, Any]:
    # Model dimuat lazy saat prediksi pertama; sebelum itu mode masih
    # "demo" walau berkas .onnx tersedia. Laporkan "onnx" bila berkasnya
    # ada dan belum ada error muat, supaya status UI tidak menyesatkan.
    mode = registry.mode
    if mode == "demo" and not registry.load_error and any(
        registry._onnx_files(k) for k in registry.dirs
    ):
        mode = "onnx"
    return {
        "status": "ok",
        "models": registry.available(),
        "loaded": registry.current,
        "mode": mode,
        "labels": registry.labels,
        "load_error": registry.load_error,
    }


@app.post("/predict")
def predict(body: PredictIn) -> JSONResponse:
    start = time.perf_counter()
    key = body.model if body.model in registry.dirs else registry.default
    result = registry.predict(body.text, key)
    probs = sorted(result["probs"], key=lambda x: x["score"], reverse=True)
    top = probs[0]
    payload = {
        "label": top["label"],
        "label_display": DISPLAY.get(top["label"], top["label"]),
        "score": round(top["score"], 4),
        "probs": [{"label": p["label"], "score": round(p["score"], 4)} for p in probs],
        "keywords": result["keywords"],
        "model": key,
        "model_path": registry.dirs[key],
        "mode": registry.mode,
        "latency_ms": round((time.perf_counter() - start) * 1000, 1),
    }
    return JSONResponse(payload)




# Alias agar frontend dapat disajikan di bawah prefiks /nlp/ (nginx melepas /api).
@app.get("/api/health")
def api_health() -> Dict[str, Any]:
    return health()


@app.post("/api/predict")
def api_predict(body: PredictIn) -> JSONResponse:
    return predict(body)


# Frontend statis disajikan di "/" (dipasang paling akhir agar API tetap prioritas).
if FRONTEND_DIR.exists():
    app.mount("/", StaticFiles(directory=str(FRONTEND_DIR), html=True), name="frontend")
