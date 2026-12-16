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

# Dependências Python
COPY requirements.txt .

RUN python -m pip install --no-cache-dir --upgrade pip && \
    python -m pip install --no-cache-dir -r requirements.txt

# Código da API e agente
COPY src/ ./src/

# Documentos e histórico
COPY data/ ./data/

# Base vetorial persistida
COPY chroma_db/ ./chroma_db/

# Baixa o modelo de embeddings durante a construção da imagem.
# Evita depender de um download na primeira requisição.
RUN python -c "from sentence_transformers import SentenceTransformer; SentenceTransformer('paraphrase-multilingual-MiniLM-L12-v2')"

EXPOSE 8010

CMD ["uvicorn", "src.api_agente:app", "--host", "0.0.0.0", "--port", "8010"]