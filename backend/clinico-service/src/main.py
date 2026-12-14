from fastapi import FastAPI

from src.observabilidade import configurar_observabilidade

app = FastAPI(title="Serviço Clínico", version="0.1.0")
configurar_observabilidade(app, "clinico-service")


@app.get("/health", tags=["health"])
async def health():
    return {"status": "ok", "servico": "clinico-service"}
