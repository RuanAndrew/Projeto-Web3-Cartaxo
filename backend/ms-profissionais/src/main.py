from contextlib import asynccontextmanager
from datetime import time

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from src.api.routers import disponibilidades, especialidades, profissionais
from src.domain import models  # noqa: F401  (registra os modelos no metadata)
from src.domain.models import DiaSemana, Disponibilidade, Profissional
from src.infrastructure.database import Base, SessionLocal, engine, get_db
from src.observabilidade import configurar_observabilidade

DIAS_UTEIS = [
    DiaSemana.SEGUNDA,
    DiaSemana.TERCA,
    DiaSemana.QUARTA,
    DiaSemana.QUINTA,
    DiaSemana.SEXTA,
]

TURNOS_PADRAO = [
    (time(8, 0), time(12, 0)),
    (time(13, 0), time(17, 0)),
]


def _semear_disponibilidades_padrao() -> None:
    """Garante disponibilidade padrão (Seg-Sex, 08h-12h e 13h-17h) para os profissionais ativos."""
    db = SessionLocal()
    try:
        profissionais_ativos = db.scalars(
            select(Profissional).where(Profissional.ativo.is_(True))
        ).all()

        inseridas = 0
        for prof in profissionais_ativos:
            existentes = {
                (d.dia_semana, d.horario_inicio, d.horario_fim, d.data_atendimento)
                for d in prof.disponibilidades
            }
            for dia in DIAS_UTEIS:
                for inicio, fim in TURNOS_PADRAO:
                    chave = (dia, inicio, fim, None)
                    if chave not in existentes:
                        db.add(
                            Disponibilidade(
                                profissional_id=prof.id,
                                dia_semana=dia,
                                data_atendimento=None,
                                horario_inicio=inicio,
                                horario_fim=fim,
                            )
                        )
                        existentes.add(chave)
                        inseridas += 1

        if inseridas:
            db.commit()
            print(f"[startup] {inseridas} disponibilidade(s) padrão adicionada(s)")
    except Exception as exc:
        db.rollback()
        print(f"[aviso] seed de disponibilidades não aplicado: {exc}")
    finally:
        db.close()


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Cria as tabelas na inicialização e aplica migrações incrementais.
    Base.metadata.create_all(bind=engine)
    with engine.begin() as conn:
        conn.execute(
            text(
                "ALTER TABLE disponibilidades "
                "ADD COLUMN IF NOT EXISTS data_atendimento DATE"
            )
        )
        conn.execute(text("ALTER TABLE profissionais ADD COLUMN IF NOT EXISTS telefone VARCHAR(30)"))
        conn.execute(text("ALTER TABLE profissionais ADD COLUMN IF NOT EXISTS email_contato VARCHAR(150)"))
        conn.execute(text("ALTER TABLE profissionais ADD COLUMN IF NOT EXISTS usuario_id VARCHAR(64)"))

    _semear_disponibilidades_padrao()
    yield


app = FastAPI(
    title="MS Profissionais",
    description="Microsserviço responsável pelos profissionais de saúde, suas especialidades e disponibilidades.",
    version="0.1.0",
    lifespan=lifespan,
)

configurar_observabilidade(app, "ms-profissionais")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(profissionais.router)
app.include_router(especialidades.router)
app.include_router(disponibilidades.router)


@app.get("/health", tags=["health"])
def health(db: Session = Depends(get_db)):
    db.execute(text("SELECT 1"))
    return {"status": "ok", "database": "ok"}