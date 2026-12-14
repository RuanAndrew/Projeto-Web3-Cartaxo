from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from src.domain.models import AuditoriaEvento, Usuario


async def registrar_evento(
    db: AsyncSession,
    acao: str,
    *,
    ator: Usuario | None = None,
    alvo_id: UUID | None = None,
    detalhe: str | None = None,
    ip: str | None = None,
) -> AuditoriaEvento:
    evento = AuditoriaEvento(
        acao=acao,
        ator_id=ator.id if ator else None,
        ator_perfil=ator.perfil.value if ator else None,
        alvo_id=alvo_id,
        detalhe=detalhe,
        ip=ip,
    )
    db.add(evento)
    await db.commit()
    return evento
