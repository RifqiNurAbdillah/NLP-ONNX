FROM python:3.12-slim

WORKDIR /app

COPY nlp-demo/backend/requirements.txt backend/requirements.txt
RUN pip install --no-cache-dir -r backend/requirements.txt

COPY nlp-demo/ .

# Model ONNX quantized diambil dari GitHub Release saat build
ADD --checksum=sha256:81870cf8e8d1634afd98bea9f32f2f9307d04a39b850e23132198e3c645b164e https://github.com/RifqiNurAbdillah/NLP-ONNX/releases/download/v1.0-onnx/indobert.onnx models/indobert-p1-sentiment/model.onnx
ADD --checksum=sha256:f6afd56d61ade8c6f9c8f5b7207565f63af1d4596a0440b01a6334bb1bd568a1 https://github.com/RifqiNurAbdillah/NLP-ONNX/releases/download/v1.0-onnx/nusabert.onnx models/nusabert-sentiment/model.onnx

ENV OMP_NUM_THREADS=1 PYTHONUNBUFFERED=1

CMD ["sh", "-c", "uvicorn backend.app:app --host 0.0.0.0 --port ${PORT:-8000}"]
