import uuid
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from src.domain.models import PerfilUsuario, StatusUsuario, Usuario
from src.infrastructure.auditoria import registrar_evento
from src.infrastructure.database import SessionLocal
from src.infrastructure.sessoes import revogar_todos_refresh_usuario


def _data(valor: object) -> datetime | None:
    try:
        data = datetime.fromisoformat(str(valor).replace("Z", "+00:00"))
    except (TypeError, ValueError):
        return None
    return data if data.tzinfo else data.replace(tzinfo=timezone.utc)


def _uuid(valor: object) -> uuid.UUID | None:
    try:
        return uuid.UUID(str(valor))
    except (TypeError, ValueError, AttributeError):
        return None


async def _revogar_sessoes(id_usuario: uuid.UUID) -> None:
    try:
        await revogar_todos_refresh_usuario(str(id_usuario))
    except Exception as erro:
        print(f"[sincronizacao] falha ao revogar sessões de {id_usuario}: {erro}")


async def _excluir_conta(db: AsyncSession, usuario: Usuario) -> None:
    if usuario.perfil == PerfilUsuario.ADMIN:
        return  # protege a conta administrativa
    id_usuario = usuario.id
    await db.delete(usuario)
    await db.commit()
    await _revogar_sessoes(id_usuario)
    await registrar_evento(
        db,
        "usuario.excluido",
        alvo_id=id_usuario,
        detalhe="exclusão originada no serviço de domínio",
    )


async def aplicar_evento(db: AsyncSession, envelope: dict) -> None:
    """Aplica um evento de domínio na conta do auth (idempotente por LWW)."""
    tipo = str(envelope.get("tipo") or "")
    dados = envelope.get("dados") or {}
    campos = dados.get("campos") or {}
    ocorrido_em = _data(envelope.get("ocorrido_em"))

    if tipo.startswith("paciente."):
        id_conta = _uuid(dados.get("user_account_id"))
    elif tipo.startswith("profissional."):
        id_conta = _uuid(dados.get("usuario_id"))
    else:
        return

    if id_conta is None:
        return

    usuario = (
        await db.execute(select(Usuario).where(Usuario.id == id_conta))
    ).scalar_one_or_none()
    if usuario is None:
        return

    if tipo.endswith(".excluido"):
        await _excluir_conta(db, usuario)
        return

    if (
        usuario.sincronizado_em
        and ocorrido_em
        and ocorrido_em < usuario.sincronizado_em
    ):
        return  # evento mais antigo do que o último aplicado

    # Guardado para desfazer a alteração em memória se o commit falhar por
    # conflito de unicidade (e-mail/CPF).
    valores_originais = {
        "nome": usuario.nome,
        "email": usuario.email,
        "cpf": usuario.cpf,
        "status": usuario.status,
        "inativado_em": usuario.inativado_em,
        "sincronizado_em": usuario.sincronizado_em,
    }

    if campos.get("nome"):
        usuario.nome = str(campos["nome"]).strip()
    if campos.get("email"):
        usuario.email = str(campos["email"]).strip().lower()
    if campos.get("cpf"):
        usuario.cpf = str(campos["cpf"])
    if "ativo" in campos:
        ativo = bool(campos["ativo"])
        usuario.status = StatusUsuario.ATIVO if ativo else StatusUsuario.INATIVO
        usuario.inativado_em = None if ativo else datetime.now(timezone.utc)
    usuario.sincronizado_em = ocorrido_em or datetime.now(timezone.utc)

    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        for campo, valor in valores_originais.items():
            setattr(usuario, campo, valor)
        await registrar_evento(
            db,
            "usuario.sincronizacao_conflito",
            alvo_id=id_conta,
            detalhe=f"{tipo}: e-mail ou CPF já usado por outra conta",
        )
        return

    if usuario.status != StatusUsuario.ATIVO:
        await _revogar_sessoes(usuario.id)


async def processar_evento_usuario(envelope: dict) -> None:
    async with SessionLocal() as db:
        await aplicar_evento(db, envelope)
