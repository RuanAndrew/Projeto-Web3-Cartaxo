import logging
from contextlib import asynccontextmanager
from uuid import UUID
from .auth import admin_only, admin_staff, current_user, service_only
from .consumidor import (
    eventos_habilitados,
    iniciar_consumidor,
    processar_evento_usuario,
)
from .config import get_db
from .repository import PacienteRepository
from .schemas import PaginaPacientes, PacienteCreate, PacienteOut, PacienteUpdate
from .service import PacienteService
from .auth import ROLES_ESCRITA, ROLES_LEITURA, admin_only, admin_staff, current_user, service_only
from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi import Depends, FastAPI, Query
from sqlalchemy.ext.asyncio import AsyncSession
from fastapi import HTTPException

logging.basicConfig(level=logging.INFO)


@asynccontextmanager
async def lifespan(app: FastAPI):
    conexao = None
    if eventos_habilitados():
        try:
            conexao = await iniciar_consumidor(processar_evento_usuario)
        except Exception as erro:
            print(f"[aviso] consumidor de eventos não iniciado: {erro}")
    yield
    if conexao is not None:
        await conexao.close()


app = FastAPI(
    title="Microsserviço de Pacientes", version="1.0.0", lifespan=lifespan
)

@app.get("/health")
async def health(): return {"status": "ok", "servico": "pacientes"}

@app.post("/api/v1/pacientes", response_model=PacienteOut, status_code=201)
async def create(data: PacienteCreate, db: AsyncSession = Depends(get_db), user=Depends(admin_staff)):
    return await PacienteService(db).create(data, str(user["user_id"]))

@app.get("/api/v1/pacientes", response_model=PaginaPacientes)
async def list_patients(busca: str | None = None, ativo: bool | None = None, page: int = Query(1, ge=1), limit: int = Query(20, ge=1, le=100), db: AsyncSession = Depends(get_db), _=Depends(admin_staff)):
    items, total = await PacienteRepository(db).list(busca, ativo, page, limit)
    return {"items": items, "page": page, "limit": limit, "total": total}

@app.get("/api/v1/pacientes/me", response_model=PacienteOut)
async def meu_cadastro(db: AsyncSession = Depends(get_db), user=Depends(current_user)):
    patient = await PacienteRepository(db).by_user(user["user_id"])
    if not patient:
        raise HTTPException(404, "Nenhum cadastro de paciente vinculado a esta conta.")
    return patient

@app.get("/api/v1/pacientes/{paciente_id}", response_model=PacienteOut)
async def get_patient(paciente_id: UUID, db: AsyncSession = Depends(get_db), user=Depends(current_user)):
    patient = await PacienteService(db).get(paciente_id)

    if user["role"] not in ROLES_LEITURA and patient.user_account_id != user["user_id"]:
        raise HTTPException(403, "Acesso não autorizado")

    return patient

@app.put("/api/v1/pacientes/{paciente_id}", response_model=PacienteOut)
async def update_patient(paciente_id: UUID, data: PacienteUpdate, db: AsyncSession = Depends(get_db), user=Depends(current_user)):
    role = user["role"]
    staff = role in ROLES_ESCRITA
    patient = await PacienteService(db).get(paciente_id)

    if not staff and patient.user_account_id != user["user_id"]:
        raise HTTPException(403, "Acesso não autorizado")
    
    if not staff:
        forbidden = set(data.model_fields_set) - {"telefone_principal", "telefone_secundario", "email", "endereco", "contato_emergencia"}
        if forbidden:
            raise HTTPException(403, "Paciente só pode atualizar dados de contato")
        
    return await PacienteService(db).update(paciente_id, data, str(user["user_id"]))

@app.patch("/api/v1/pacientes/{paciente_id}/inativar", response_model=PacienteOut)
async def deactivate(paciente_id: UUID, db: AsyncSession = Depends(get_db), user=Depends(admin_only)):
    return await PacienteService(db).deactivate(paciente_id, str(user["user_id"]))

@app.patch("/api/v1/pacientes/{paciente_id}/reativar", response_model=PacienteOut)
async def reactivate(paciente_id: UUID, db: AsyncSession = Depends(get_db), user=Depends(admin_only)):
    return await PacienteService(db).reactivate(paciente_id, str(user["user_id"]))

@app.get("/api/v1/pacientes/by-user/{user_account_id}", response_model=PacienteOut)
async def by_user(user_account_id: UUID, db: AsyncSession = Depends(get_db), _=Depends(service_only)):
    patient = await PacienteRepository(db).by_user(user_account_id)

    if not patient:
        raise HTTPException(404, "Paciente não encontrado")
    return patient
