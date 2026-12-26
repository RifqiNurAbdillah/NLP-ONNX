# Dasbor Sentimen Tweet · NLP (versi ONNX)

Dasbor analitik gaya BI + backend FastAPI untuk klasifikasi sentimen tweet berbahasa Indonesia (3 kelas: negatif, netral, positif).
Backend bisa menjalankan model dalam tiga mode, berurutan: **ONNX** (`onnxruntime`) → **safetensors** (`transformers`) → **demo** (heuristik kata kunci).

## Struktur file

```
nlp-demo/
├── backend/
│   ├── app.py              # FastAPI: /health, /predict, serve frontend (mode ONNX + hf + demo)
│   ├── requirements.txt
│   └── __init__.py
├── frontend/
│   ├── index.html
│   ├── styles.css
│   └── app.js
├── models/
│   ├── indobert-p1-sentiment/     # model IndoBERT (pilihan default di UI)
│   │   ├── config.json            # sudah disertakan (id2label: negative/neutral/positive)
│   │   ├── tokenizer.json         # sudah disertakan
│   │   └── model.onnx             # ← TARUH FILE ONNX INDOBERT DI SINI
│   └── nusabert-sentiment/
│       ├── config.json            # sudah disertakan
│       ├── tokenizer.json         # sudah disertakan
│       └── model.onnx             # ← TARUH FILE ONNX NUSABERT DI SINI
└── README.md
```

**Aturan penempatan file ONNX:**
- Nama file bebas, asal berekstensi `.onnx` (backend mengambil `.onnx` pertama secara alfabetis di dalam folder model, jadi cukup satu per folder).
- Harus berada di dalam folder model sendiri, bukan di root `models/`.
- `config.json` dan `tokenizer.json` sudah disediakan; jangan dihapus. `config.json` dipakai untuk `id2label` (urutan kelas) dan batas panjang; `tokenizer.json` untuk tokenisasi.
- Jika `config.json` punya `id2label` 3 kelas, logit ONNX harus berjumlah 3 dan urutannya sesuai (0=negative, 1=neutral, 2=positive seperti model asal).
- Jangan campur dua file `.onnx` (mis. fp32 + int8) dalam satu folder — backend akan memilih yang pertama menurut urutan abjad.

## Install & jalankan

```bash
cd nlp-demo
pip install -r backend/requirements.txt
uvicorn backend.app:app --host 127.0.0.1 --port 8000
```

Buka `http://127.0.0.1:8000/`. Untuk deploy di host ber-RAM kecil:

```bash
OMP_NUM_THREADS=1 ulimit -v 2500000; \
  python -m uvicorn backend.app:app --host 0.0.0.0 --port 8000
```

## Endpoint

- `GET /health` → `{"mode":"onnx"|"hf"|"demo", "loaded":..., "labels":[...], "load_error":...}`
- `POST /predict` dengan body `{"text":"...","model":"indobert"|"nusabert"}`
- Alias `/api/health`, `/api/predict` untuk dipasang di bawah prefiks nginx `/nlp/`.

## Menaruh model lewat env var

```bash
MODEL_ID=/path/ke/indobert-onnx \
MODEL_NUSA_ID=/path/ke/nusabert-onnx \
uvicorn backend.app:app --port 8000
```

Nama folder default:
- `models/indobert-p1-sentiment` (env `MODEL_ID`) — IndoBERT p1, akurasi 0,8507 (data uji 991 tweet)
- `models/nusabert-sentiment` (env `MODEL_NUSA_ID`) — NusaBERT, akurasi 0,8022

## Catatan ONNX

- Backend membaca nama input dari model secara otomatis (`input_ids`, `attention_mask`, `token_type_ids`).
- Softmax dilakukan di backend; model cukup mengeluarkan logits mentah.
- Bila file ONNX rusak/tidak cocok, error tercatat di `load_error` dan backend mencoba safetensors, lalu mode demo.
- Teks selalu dibersihkan dengan fungsi yang sama seperti saat pelatihan (`cleaning_tweet_indobert_p1`) sebelum masuk model.
