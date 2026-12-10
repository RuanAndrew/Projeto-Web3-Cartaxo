from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from pydantic import BaseModel

from src.core.config import JWT_ALGORITHM, JWT_SECRET_KEY

bearer_scheme = HTTPBearer(auto_error=False)


class UsuarioAutenticado(BaseModel):
    id: str
    perfil: str


def obter_usuario_atual(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> UsuarioAutenticado:
    if credentials is None or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token de acesso ausente.",
        )

    try:
        payload = jwt.decode(
            credentials.credentials,
            JWT_SECRET_KEY,
            algorithms=[JWT_ALGORITHM],
        )
    except JWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token inválido ou expirado.",
        )

    sub = payload.get("sub")
    if not sub:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token sem identificador de usuário válido.",
        )

    perfil = str(
        payload.get("perfil") or payload.get("role") or "PACIENTE"
    ).upper()

    return UsuarioAutenticado(id=str(sub), perfil=perfil)


def exigir_equipe_clinica(
    usuario: UsuarioAutenticado = Depends(obter_usuario_atual),
) -> UsuarioAutenticado:
    if usuario.perfil not in ("ADMIN", "ATENDENTE", "PROFISSIONAL"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Acesso restrito à equipe da clínica.",
        )
    return usuario
