from uuid import UUID
import httpx
from src.core.config import settings


async def obter_especialidades_profissional(token: str, usuario_id: UUID) -> list[str]:
    """Retorna os nomes das especialidades do profissional vinculado a usuario_id."""
    url = f"{settings.profissionais_service_url.rstrip('/')}/profissionais"
    try:
        async with httpx.AsyncClient(timeout=settings.pacientes_timeout_segundos) as cliente:
            resp = await cliente.get(url, headers={"Authorization": f"Bearer {token}"})
    except httpx.RequestError:
        return []

    if resp.status_code != 200:
        return []

    dados = resp.json()
    if not isinstance(dados, list):
        return []

    alvo = str(usuario_id).lower()
    for prof in dados:
        if str(prof.get("usuario_id") or "").lower() == alvo:
            especialidades = prof.get("especialidades") or []
            nomes: list[str] = []
            for esp in especialidades:
                if isinstance(esp, dict) and esp.get("nome"):
                    nomes.append(str(esp["nome"]).strip())
                elif isinstance(esp, str) and esp.strip():
                    nomes.append(esp.strip())
            return nomes

    return []