FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    HF_HOME=/opt/huggingface \
    TZ=America/Fortaleza \
    TOKENIZERS_PARALLELISM=false

WORKDIR /app

# Dependências do sistema
RUN apt-get update && \
    apt-get install -y --no-install-recommends \
        libgomp1 \
        tzdata && \
    rm -rf /var/lib/apt/lists/*

COPY requirements.txt .

RUN python -m pip install --no-cache-dir --upgrade pip && \
    python -m pip install --no-cache-dir -r requirements.txt

COPY src/ ./src/

COPY data/ ./data/

RUN python -c "from sentence_transformers import SentenceTransformer; SentenceTransformer('paraphrase-multilingual-MiniLM-L12-v2')"

RUN mkdir -p chroma_db && python src/ingestion.py

RUN python -c "import chromadb; c = chromadb.PersistentClient(path='chroma_db'); col = c.get_collection(name='telecondutas_sus'); total = col.count(); print(f'Coleção telecondutas_sus: {total} documentos'); assert total > 0, 'Coleção vazia'"

EXPOSE 8010

CMD ["uvicorn", "src.api_agente:app", "--host", "0.0.0.0", "--port", "8010"]
