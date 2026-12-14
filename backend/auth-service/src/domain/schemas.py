from datetime import date, datetime
from uuid import UUID

from pydantic import (
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    field_validator,
    model_validator,
)

from src.core.validadores import validar_cpf
from src.domain.models import PerfilUsuario, StatusUsuario



class UsuarioOut(BaseModel):

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    nome: str
    email: EmailStr
    cpf: str | None
    perfil: PerfilUsuario
    status: StatusUsuario
    criado_em: datetime
    atualizado_em: datetime
    inativado_em: datetime | None


class AuditoriaEventoOut(BaseModel):

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    acao: str
    ator_id: UUID | None
    ator_perfil: str | None
    alvo_id: UUID | None
    detalhe: str | None
    ip: str | None
    criado_em: datetime


class SessaoOut(BaseModel):

    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expira_em: int
    usuario: UsuarioOut


class MensagemSaida(BaseModel):
    mensagem: str



class CadastroIn(BaseModel):

    nome: str = Field(min_length=1, max_length=150)
    email: EmailStr
    senha: str = Field(min_length=6, max_length=72)
    perfil: PerfilUsuario
    cpf: str | None = Field(default=None, max_length=14)

    @field_validator("cpf")
    @classmethod
    def cpf_valido(cls, value):
        return validar_cpf(value) if value else value

    @model_validator(mode="after")
    def cpf_obrigatorio_para_paciente(self):
        if self.perfil == PerfilUsuario.PACIENTE and not self.cpf:
            raise ValueError("CPF é obrigatório para o perfil PACIENTE.")
        return self


class StatusUsuarioIn(BaseModel):

    status: StatusUsuario


class RedefinirSenhaIn(BaseModel):

    senha: str = Field(min_length=6, max_length=72)


class LoginIn(BaseModel):

    email: str = Field(min_length=3, max_length=255)
    senha: str = Field(min_length=1, max_length=72)


class RenovarIn(BaseModel):

    refresh_token: str = Field(min_length=1)


class LogoutIn(BaseModel):

    refresh_token: str | None = None


class ValidacaoOut(BaseModel):

    valido: bool
    id: UUID
    perfil: PerfilUsuario
    status: StatusUsuario

class AtualizarMeuPerfilIn(BaseModel):
    email: EmailStr | None = None
    senha_atual: str = Field(min_length=1, max_length=72)
    nova_senha: str | None = Field(default=None, min_length=6, max_length=72)

class PrimeiroAcessoIn(BaseModel):
    cpf: str = Field(max_length=14)
    data_nascimento: date
    email: EmailStr
    senha: str = Field(min_length=6, max_length=72)

    @field_validator("cpf")
    @classmethod
    def cpf_valido(cls, value):
        return validar_cpf(value)

class AutocadastroPacienteIn(BaseModel):
    nome_completo: str = Field(min_length=2, max_length=200)
    cpf: str = Field(max_length=14)
    data_nascimento: date
    telefone_principal: str = Field(min_length=8, max_length=30)
    sexo: str = Field(default="NAO_INFORMAR", max_length=30)
    email: EmailStr
    senha: str = Field(min_length=6, max_length=72)

    @field_validator("cpf")
    @classmethod
    def cpf_valido(cls, value):
        return validar_cpf(value)
