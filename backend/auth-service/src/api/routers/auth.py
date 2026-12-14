from datetime import datetime, timedelta, timezone
import re
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
import httpx
from jose import JWTError, jwt
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from src.api.dependencies import obter_usuario_atual, portador, exigir_perfil
from src.core.config import settings
from src.core.security import (
    criar_token_acesso,
    decodificar_token,
    gerar_refresh_token,
    hash_senha,
    verificar_senha,
)
from src.domain.models import (
    AuditoriaEvento,
    PerfilUsuario,
    StatusUsuario,
    Usuario,
)
from src.domain.schemas import (
    AtualizarMeuPerfilIn,
    AuditoriaEventoOut,
    AutocadastroPacienteIn,
    CadastroIn,
    LoginIn,
    LogoutIn,
    MensagemSaida,
    PrimeiroAcessoIn,
    RedefinirSenhaIn,
    RenovarIn,
    SessaoOut,
    StatusUsuarioIn,
    ValidacaoOut,
    UsuarioOut,
)
from src.infrastructure.auditoria import registrar_evento
from src.infrastructure.database import get_db
from src.infrastructure.eventos import publicar_evento
from src.infrastructure.ratelimit import ip_do_cliente, verificar_limite
from src.infrastructure.sessoes import (
    buscar_usuario_do_refresh,
    revogar_refresh,
    revogar_todos_refresh_usuario,
    revogar_token_acesso,
    salvar_refresh,
)

router = APIRouter(prefix="/auth", tags=["auth"])

# Matriz de quem pode criar cada perfil (README do serviço):
# ADMIN cadastra profissional, atendente e paciente; ATENDENTE só paciente.
PERFIS_CRIADOS_POR_ADMIN = {
    PerfilUsuario.PROFISSIONAL,
    PerfilUsuario.ATENDENTE,
    PerfilUsuario.PACIENTE,
}
PERFIS_CRIADOS_POR_ATENDENTE = {PerfilUsuario.PACIENTE}


def _somente_digitos(valor: object) -> str:
    return re.sub(r"\D", "", str(valor or ""))


def _validar_perfil_do_cadastro(criador: Usuario, perfil: PerfilUsuario) -> None:
    if criador.perfil == PerfilUsuario.ADMIN:
        permitido = perfil in PERFIS_CRIADOS_POR_ADMIN
    elif criador.perfil == PerfilUsuario.ATENDENTE:
        permitido = perfil in PERFIS_CRIADOS_POR_ATENDENTE
    else:
        permitido = False

    if not permitido:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=(
                "Você não tem permissão para cadastrar usuários com o perfil "
                f"{perfil.value}."
            ),
        )


def _para_sessao_out(usuario: Usuario, access: str, vida_segundos: int, refresh: str) -> SessaoOut:
    return SessaoOut(
        access_token=access,
        refresh_token=refresh,
        token_type="bearer",
        expira_em=vida_segundos,
        usuario=UsuarioOut.model_validate(usuario),
    )


@router.post("/register", response_model=UsuarioOut, status_code=status.HTTP_201_CREATED)
async def cadastrar_usuario(
    dados: CadastroIn,
    usuario_autorizado: Usuario = Depends(exigir_perfil(PerfilUsuario.ADMIN, PerfilUsuario.ATENDENTE)),
    db: AsyncSession = Depends(get_db),
) -> UsuarioOut:
    _validar_perfil_do_cadastro(usuario_autorizado, dados.perfil)

    email = dados.email.lower()
    if (
        await db.execute(select(Usuario).where(Usuario.email == email))
    ).scalar_one_or_none() is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="E-mail já cadastrado.",
        )
    if dados.cpf and (
        await db.execute(select(Usuario).where(Usuario.cpf == dados.cpf))
    ).scalar_one_or_none() is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="CPF já cadastrado.",
        )

    usuario = Usuario(
        nome=dados.nome.strip(),
        email=email,
        cpf=dados.cpf,
        senha_hash=hash_senha(dados.senha),
        perfil=dados.perfil,
        status=StatusUsuario.ATIVO,
    )
    db.add(usuario)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="E-mail ou CPF já cadastrado.",
        )
    await db.refresh(usuario)

    await registrar_evento(
        db,
        "usuario.criado",
        ator=usuario_autorizado,
        alvo_id=usuario.id,
        detalhe=f"perfil={usuario.perfil.value}",
    )
    await publicar_evento(
        "usuario.criado",
        {
            "usuario_id": str(usuario.id),
            "perfil": usuario.perfil.value,
            "email": usuario.email,
        },
    )
    return UsuarioOut.model_validate(usuario)


@router.get("/usuarios", response_model=list[UsuarioOut])
async def listar_usuarios(
    perfil: PerfilUsuario | None = Query(default=None),
    status_filtro: StatusUsuario | None = Query(default=None, alias="status"),
    busca: str | None = Query(default=None),
    usuario_autorizado: Usuario = Depends(exigir_perfil(PerfilUsuario.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> list[UsuarioOut]:
    consulta = select(Usuario)
    if perfil is not None:
        consulta = consulta.where(Usuario.perfil == perfil)
    if status_filtro is not None:
        consulta = consulta.where(Usuario.status == status_filtro)
    if busca and busca.strip():
        termo = f"%{busca.strip().lower()}%"
        consulta = consulta.where(
            or_(
                Usuario.nome.ilike(termo),
                Usuario.email.ilike(termo),
                Usuario.cpf.ilike(termo),
            )
        )
    consulta = consulta.order_by(Usuario.criado_em.desc())
    usuarios = (await db.execute(consulta)).scalars().all()
    return [UsuarioOut.model_validate(u) for u in usuarios]


@router.patch("/usuarios/{usuario_id}/status", response_model=UsuarioOut)
async def atualizar_status_usuario(
    usuario_id: uuid.UUID,
    dados: StatusUsuarioIn,
    usuario_autorizado: Usuario = Depends(obter_usuario_atual),
    db: AsyncSession = Depends(get_db),
) -> UsuarioOut:
    usuario = (
        await db.execute(select(Usuario).where(Usuario.id == usuario_id))
    ).scalar_one_or_none()
    if usuario is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Usuário não encontrado.",
        )

    # ADMIN gerencia qualquer conta; ATENDENTE só ativa/inativa contas de
    # pacientes (necessário para sincronizar com a ficha clínica na recepção).
    if usuario_autorizado.perfil == PerfilUsuario.ATENDENTE:
        if usuario.perfil != PerfilUsuario.PACIENTE:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Atendente só pode ativar ou inativar contas de pacientes.",
            )
    elif usuario_autorizado.perfil != PerfilUsuario.ADMIN:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Acesso restrito aos perfis: ADMIN, ATENDENTE.",
        )

    if usuario.id == usuario_autorizado.id and dados.status == StatusUsuario.INATIVO:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Você não pode inativar a sua própria conta.",
        )

    usuario.status = dados.status
    usuario.inativado_em = (
        datetime.now(timezone.utc)
        if dados.status == StatusUsuario.INATIVO
        else None
    )
    await db.commit()
    if dados.status == StatusUsuario.INATIVO:
        await revogar_todos_refresh_usuario(str(usuario.id))
    await db.refresh(usuario)

    acao = (
        "usuario.inativado"
        if dados.status == StatusUsuario.INATIVO
        else "usuario.reativado"
    )
    await registrar_evento(
        db, acao, ator=usuario_autorizado, alvo_id=usuario.id
    )
    await publicar_evento(
        acao,
        {"usuario_id": str(usuario.id), "perfil": usuario.perfil.value},
    )
    return UsuarioOut.model_validate(usuario)


@router.patch("/usuarios/{usuario_id}/senha", response_model=UsuarioOut)
async def redefinir_senha_usuario(
    usuario_id: uuid.UUID,
    dados: RedefinirSenhaIn,
    usuario_autorizado: Usuario = Depends(exigir_perfil(PerfilUsuario.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> UsuarioOut:
    usuario = (
        await db.execute(select(Usuario).where(Usuario.id == usuario_id))
    ).scalar_one_or_none()
    if usuario is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Usuário não encontrado.",
        )
    usuario.senha_hash = hash_senha(dados.senha)
    await db.commit()
    await revogar_todos_refresh_usuario(str(usuario.id))
    await db.refresh(usuario)

    await registrar_evento(
        db,
        "usuario.senha_redefinida",
        ator=usuario_autorizado,
        alvo_id=usuario.id,
        detalhe="redefinição pelo administrador",
    )
    await publicar_evento(
        "usuario.senha_redefinida",
        {"usuario_id": str(usuario.id), "origem": "admin"},
    )
    return UsuarioOut.model_validate(usuario)


@router.delete("/usuarios/{usuario_id}", response_model=MensagemSaida)
async def excluir_usuario(
    usuario_id: uuid.UUID,
    usuario_autorizado: Usuario = Depends(exigir_perfil(PerfilUsuario.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> MensagemSaida:
    usuario = (
        await db.execute(select(Usuario).where(Usuario.id == usuario_id))
    ).scalar_one_or_none()
    if usuario is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Usuário não encontrado.",
        )
    if usuario.id == usuario_autorizado.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Você não pode excluir a sua própria conta.",
        )
    if usuario.perfil == PerfilUsuario.ADMIN:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Contas de administrador não podem ser excluídas pela API.",
        )

    perfil = usuario.perfil.value
    await db.delete(usuario)
    await db.commit()
    await revogar_todos_refresh_usuario(str(usuario_id))

    await registrar_evento(
        db, "usuario.excluido", ator=usuario_autorizado, alvo_id=usuario_id
    )
    await publicar_evento(
        "usuario.excluido",
        {"usuario_id": str(usuario_id), "perfil": perfil},
    )
    return MensagemSaida(mensagem="Usuário excluído.")


@router.post("/login", response_model=SessaoOut)
async def login(
    dados: LoginIn,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> SessaoOut:
    email = dados.email.lower()
    await verificar_limite(f"login:{email}:{ip_do_cliente(request)}")
    usuario = (
        await db.execute(select(Usuario).where(Usuario.email == email))
    ).scalar_one_or_none()

    if usuario is None or not verificar_senha(dados.senha, usuario.senha_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Credenciais invÃ¡lidas.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if usuario.status != StatusUsuario.ATIVO:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Conta inativa. Procure a administraÃ§Ã£o da clÃ­nica.",
        )

    access, jti, vida_segundos = criar_token_acesso(usuario)
    refresh = gerar_refresh_token()
    await salvar_refresh(
        refresh,
        str(usuario.id),
        ttl_segundos=settings.jwt_refresh_token_expire_days * 24 * 60 * 60,
    )

    await registrar_evento(
        db,
        "usuario.login",
        ator=usuario,
        ip=ip_do_cliente(request),
    )
    await publicar_evento(
        "usuario.login",
        {"usuario_id": str(usuario.id), "perfil": usuario.perfil.value},
    )
    return _para_sessao_out(usuario, access, vida_segundos, refresh)


def _gerar_token_servico() -> str:
    agora = datetime.now(timezone.utc)
    payload = {
        "sub": str(uuid.uuid4()),
        "jti": str(uuid.uuid4()),
        "role": "admin",
        "perfil": "ADMIN",
        "iat": int(agora.timestamp()),
        "exp": int((agora + timedelta(minutes=2)).timestamp()),
    }
    return jwt.encode(
        payload,
        settings.jwt_secret_key,
        algorithm=settings.jwt_algorithm,
    )


@router.post("/primeiro-acesso", response_model=SessaoOut, status_code=status.HTTP_201_CREATED)
async def primeiro_acesso_paciente(
    dados: PrimeiroAcessoIn,
    db: AsyncSession = Depends(get_db),
) -> SessaoOut:
    # 1. Verifica se já existe conta no auth-service com esse CPF ou e-mail
    existente = (
        await db.execute(
            select(Usuario).where(
                or_(
                    Usuario.cpf == dados.cpf,
                    Usuario.email == dados.email.lower(),
                )
            )
        )
    ).scalars().first()

    if existente is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="JÃ¡ existe uma conta ativa com este CPF ou e-mail. Use o login normal.",
        )

    # 2. Consulta o prÃ©-cadastro do paciente pelo CPF no pacientes-service
    headers_servico = {"Authorization": f"Bearer {_gerar_token_servico()}"}
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.get(
                f"{settings.pacientes_service_url}/api/v1/pacientes",
                params={"busca": dados.cpf, "limit": 10},
                headers=headers_servico,
            )
    except httpx.RequestError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="ServiÃ§o de pacientes indisponÃ­vel no momento. Tente novamente em instantes.",
        )

    if resp.status_code != 200:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="NÃ£o foi possÃ­vel validar o CPF no cadastro da clÃ­nica.",
        )

    itens = resp.json().get("items", [])
    paciente_ficha = next(
        (p for p in itens if _somente_digitos(p.get("cpf")) == dados.cpf),
        None,
    )

    if paciente_ficha is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="CPF nÃ£o encontrado no prÃ©-cadastro da clÃ­nica. Solicite seu cadastro na recepÃ§Ã£o.",
        )

    if paciente_ficha.get("user_account_id"):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Este cadastro já possui uma conta ativada. Faça login com seu e-mail e senha.",
        )

    data_ficha = str(paciente_ficha.get("data_nascimento", "")).split("T")[0]
    if data_ficha != dados.data_nascimento.isoformat():
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Os dados informados não conferem com o pré-cadastro da clínica.",
        )

    # 3. Cria a conta de login no auth-service com perfil PACIENTE
    usuario = Usuario(
        nome=paciente_ficha["nome_completo"].strip(),
        email=dados.email.strip().lower(),
        cpf=dados.cpf,
        senha_hash=hash_senha(dados.senha),
        perfil=PerfilUsuario.PACIENTE,
        status=StatusUsuario.ATIVO,
    )
    db.add(usuario)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Este e-mail ou CPF já está cadastrado.",
        )
    await db.refresh(usuario)

    # 4. Vincula o user_account_id na ficha clínica do pacientes-service
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp_put = await client.put(
                f"{settings.pacientes_service_url}/api/v1/pacientes/{paciente_ficha['id']}",
                json={"user_account_id": str(usuario.id)},
                headers=headers_servico,
            )
    except httpx.RequestError:
        await db.delete(usuario)
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Não foi possível vincular sua ficha clínica. Tente novamente em instantes.",
        )

    if resp_put.status_code not in (200, 201):
        await db.delete(usuario)
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Falha ao vincular sua conta ao cadastro clínico.",
        )

    access, _jti, vida_segundos = criar_token_acesso(usuario)
    refresh = gerar_refresh_token()
    await salvar_refresh(
        refresh,
        str(usuario.id),
        ttl_segundos=settings.jwt_refresh_token_expire_days * 24 * 60 * 60,
    )
    return _para_sessao_out(usuario, access, vida_segundos, refresh)




@router.post("/autocadastro-paciente", response_model=SessaoOut, status_code=status.HTTP_201_CREATED)
async def autocadastro_paciente(
    dados: AutocadastroPacienteIn,
    db: AsyncSession = Depends(get_db),
) -> SessaoOut:
    email_limpo = dados.email.strip().lower()
    nome_limpo = dados.nome_completo.strip()

    # 1. Verifica se já existe conta no auth-service com esse CPF ou e-mail
    existente = (
        await db.execute(
            select(Usuario).where(
                or_(
                    Usuario.cpf == dados.cpf,
                    Usuario.email == email_limpo,
                )
            )
        )
    ).scalars().first()

    if existente is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="JÃ¡ existe uma conta cadastrada com este CPF ou e-mail. FaÃ§a login com suas credenciais.",
        )

    headers_servico = {"Authorization": f"Bearer {_gerar_token_servico()}"}

    # 2. Verifica se jÃ¡ existe prÃ©-cadastro na recepÃ§Ã£o para este CPF
    paciente_existente = None
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp_busca = await client.get(
                f"{settings.pacientes_service_url}/api/v1/pacientes",
                params={"busca": dados.cpf, "limit": 10},
                headers=headers_servico,
            )
    except httpx.RequestError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Serviço de pacientes indisponível no momento. Tente novamente em instantes.",
        )

    if resp_busca.status_code != 200:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Não foi possível verificar o cadastro clínico no momento.",
        )

    itens = resp_busca.json().get("items", [])
    paciente_existente = next(
        (p for p in itens if _somente_digitos(p.get("cpf")) == dados.cpf),
        None,
    )

    if paciente_existente is not None:
        if paciente_existente.get("user_account_id"):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Este CPF já possui uma conta ativada. Faça login com seu e-mail e senha.",
            )
        data_ficha = str(paciente_existente.get("data_nascimento", "")).split("T")[0]
        if data_ficha != dados.data_nascimento.isoformat():
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Este CPF já possui pré-cadastro na clínica, mas a data de nascimento não confere.",
            )

    # 3. Cria a conta no auth-service com perfil PACIENTE
    usuario = Usuario(
        nome=nome_limpo,
        email=email_limpo,
        cpf=dados.cpf,
        senha_hash=hash_senha(dados.senha),
        perfil=PerfilUsuario.PACIENTE,
        status=StatusUsuario.ATIVO,
    )
    db.add(usuario)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Este e-mail ou CPF jÃ¡ estÃ¡ cadastrado.",
        )
    await db.refresh(usuario)

    # 4. Cria ou vincula a ficha clÃ­nica no pacientes-service
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            if paciente_existente is not None:
                resp_pac = await client.put(
                    f"{settings.pacientes_service_url}/api/v1/pacientes/{paciente_existente['id']}",
                    json={
                        "email": email_limpo,
                        "telefone_principal": dados.telefone_principal.strip(),
                        "user_account_id": str(usuario.id),
                    },
                    headers=headers_servico,
                )
            else:
                resp_pac = await client.post(
                    f"{settings.pacientes_service_url}/api/v1/pacientes",
                    json={
                        "nome_completo": nome_limpo,
                        "cpf": dados.cpf,
                        "data_nascimento": dados.data_nascimento.isoformat(),
                        "sexo": dados.sexo or "NAO_INFORMAR",
                        "telefone_principal": dados.telefone_principal.strip(),
                        "email": email_limpo,
                        "user_account_id": str(usuario.id),
                    },
                    headers=headers_servico,
                )
    except httpx.RequestError:
        await db.delete(usuario)
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="NÃ£o foi possÃ­vel concluir o cadastro clÃ­nico. Tente novamente.",
        )

    if resp_pac.status_code not in (200, 201):
        # Faz rollback da conta no auth-service caso o pacientes-service rejeite (ex.: CPF invÃ¡lido)
        await db.delete(usuario)
        await db.commit()
        detalhe_erro = "Verifique os dados informados (CPF e data de nascimento) e tente novamente."
        try:
            body_err = resp_pac.json()
            if isinstance(body_err.get("detail"), str):
                detalhe_erro = body_err["detail"]
            elif isinstance(body_err.get("detail"), list) and body_err["detail"]:
                detalhe_erro = body_err["detail"][0].get("msg", detalhe_erro).replace("Value error, ", "")
        except Exception:
            pass
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=detalhe_erro,
        )

    access, _jti, vida_segundos = criar_token_acesso(usuario)
    refresh = gerar_refresh_token()
    await salvar_refresh(
        refresh,
        str(usuario.id),
        ttl_segundos=settings.jwt_refresh_token_expire_days * 24 * 60 * 60,
    )
    return _para_sessao_out(usuario, access, vida_segundos, refresh)


@router.get("/me", response_model=UsuarioOut)
async def quem_sou_eu(
    usuario: Usuario = Depends(obter_usuario_atual),
) -> UsuarioOut:
    return UsuarioOut.model_validate(usuario)

@router.patch("/me", response_model=SessaoOut)
async def atualizar_meu_perfil(
    dados: AtualizarMeuPerfilIn,
    usuario: Usuario = Depends(obter_usuario_atual),
    cred=Depends(portador),
    db: AsyncSession = Depends(get_db),
) -> SessaoOut:
    if not verificar_senha(dados.senha_atual, usuario.senha_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Senha atual incorreta.",
        )

    alterou = False
    alterou_email = False

    if dados.email is not None:
        novo_email = dados.email.strip().lower()
        if novo_email and novo_email != usuario.email:
            usuario.email = novo_email
            alterou = True
            alterou_email = True

    trocou_senha = False
    if dados.nova_senha is not None and dados.nova_senha.strip():
        usuario.senha_hash = hash_senha(dados.nova_senha)
        alterou = True
        trocou_senha = True

    if not alterou:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Informe um novo e-mail ou uma nova senha para atualizar.",
        )

    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Este e-mail jÃ¡ estÃ¡ em uso por outra conta.",
        )

    await db.refresh(usuario)

    # Revoga o access_token anterior (e todos os refresh tokens se alterou a senha)
    try:
        claims = decodificar_token(cred.credentials)
        await revogar_token_acesso(claims["jti"], claims["exp"])
    except (JWTError, KeyError):
        pass

    if trocou_senha:
        await revogar_todos_refresh_usuario(str(usuario.id))
        await registrar_evento(
            db,
            "usuario.senha_redefinida",
            ator=usuario,
            alvo_id=usuario.id,
            detalhe="alteração pelo próprio usuário",
        )
        await publicar_evento(
            "usuario.senha_redefinida",
            {"usuario_id": str(usuario.id), "origem": "proprio_usuario"},
        )

    if alterou_email:
        await publicar_evento(
            "usuario.atualizado",
            {
                "usuario_id": str(usuario.id),
                "campos": {"email": usuario.email},
            },
        )

    access, _jti, vida_segundos = criar_token_acesso(usuario)
    refresh = gerar_refresh_token()
    await salvar_refresh(
        refresh,
        str(usuario.id),
        ttl_segundos=settings.jwt_refresh_token_expire_days * 24 * 60 * 60,
    )
    return _para_sessao_out(usuario, access, vida_segundos, refresh)

@router.get("/validate", response_model=ValidacaoOut)
async def validar_token(
    usuario: Usuario = Depends(obter_usuario_atual),
) -> ValidacaoOut:
    return ValidacaoOut(
        valido=True,
        id=usuario.id,
        perfil=usuario.perfil,
        status=usuario.status,
    )


@router.post("/logout", response_model=MensagemSaida)
async def encerrar_sessao(
    dados: LogoutIn | None = None,
    usuario: Usuario = Depends(obter_usuario_atual),
    cred = Depends(portador),
    db: AsyncSession = Depends(get_db),
) -> MensagemSaida:
    try:
        claims = decodificar_token(cred.credentials)
        await revogar_token_acesso(claims["jti"], claims["exp"])
    except (JWTError, KeyError):
        pass

    if dados is not None and dados.refresh_token:
        await revogar_refresh(dados.refresh_token)

    return MensagemSaida(mensagem="SessÃ£o encerrada.")


@router.post("/refresh", response_model=SessaoOut)
async def renovar_sessao(
    dados: RenovarIn,
    db: AsyncSession = Depends(get_db),
) -> SessaoOut:
    id_usuario = await buscar_usuario_do_refresh(dados.refresh_token)
    if id_usuario is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token invÃ¡lido ou expirado.",
        )

    try:
        id_uuid = uuid.UUID(id_usuario)
    except ValueError:
        raise HTTPException(status_code=401, detail="Refresh token invÃ¡lido.")

    usuario = (
        await db.execute(select(Usuario).where(Usuario.id == id_uuid))
    ).scalar_one_or_none()
    if usuario is None:
        await revogar_refresh(dados.refresh_token)
        raise HTTPException(status_code=401, detail="Refresh token invÃ¡lido.")

    if usuario.status != StatusUsuario.ATIVO:
        await revogar_refresh(dados.refresh_token)
        raise HTTPException(status_code=403, detail="Conta inativa.")

    await revogar_refresh(dados.refresh_token)
    access, jti, vida_segundos = criar_token_acesso(usuario)
    novo_refresh = gerar_refresh_token()
    await salvar_refresh(
        novo_refresh,
        str(usuario.id),
        ttl_segundos=settings.jwt_refresh_token_expire_days * 24 * 60 * 60,
    )
    return _para_sessao_out(usuario, access, vida_segundos, novo_refresh)


@router.get("/auditoria", response_model=list[AuditoriaEventoOut])
async def consultar_auditoria(
    acao: str | None = Query(default=None),
    limite: int = Query(default=100, ge=1, le=500),
    usuario_autorizado: Usuario = Depends(exigir_perfil(PerfilUsuario.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> list[AuditoriaEventoOut]:
    consulta = select(AuditoriaEvento)
    if acao:
        consulta = consulta.where(AuditoriaEvento.acao == acao)
    consulta = consulta.order_by(AuditoriaEvento.criado_em.desc()).limit(limite)
    eventos = (await db.execute(consulta)).scalars().all()
    return [AuditoriaEventoOut.model_validate(e) for e in eventos]


