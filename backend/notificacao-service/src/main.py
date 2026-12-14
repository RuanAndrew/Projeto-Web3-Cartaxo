from fastapi import FastAPI

from src.observabilidade import configurar_observabilidade

app = FastAPI(title="Serviço de Notificações", version="0.1.0")
configurar_observabilidade(app, "notificacao-service")


@app.get("/health", tags=["health"])
async def health():
    return {"status": "ok", "servico": "notificacao-service"}
