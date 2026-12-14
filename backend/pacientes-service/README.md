# Microsserviço de Pacientes (`pacientes-service`)
API FastAPI independente com PostgreSQL próprio para gerenciamento cadastral de pacientes. O serviço não consulta bancos de outros microsserviços; recebe `user_account_id` como UUID opaco e valida tokens JWT localmente com a mesma chave e algoritmo configurados nos demais serviços.
## Tecnologias
* **FastAPI** + **Uvicorn** (Python 3.11+)
* **SQLAlchemy 2.0 (Async)** + **AsyncPG** + **PostgreSQL 15+**
* **Alembic** para versionamento de schema (`UUID v4`)
* **Pytest** + **HTTPX** para testes automatizados
## Variáveis de Ambiente
| Variável | Descrição | Valor Padrão |
| :--- | :--- | :--- |
| `DATABASE_URL` | String de conexão PostgreSQL (`postgresql+asyncpg://...`) | Definida no `docker-compose.yml` |
| `JWT_SECRET_KEY` | Chave secreta compartilhada com o `auth-service` | `changeme-super-secret` (alterar em produção) |
| `JWT_ALGORITHM` | Algoritmo de assinatura do token JWT | `HS256` |
## Executar com Docker Compose
Na raiz do repositório:
```powershell
docker compose up -d --build pacientes-db pacientes-service api-gateway
```
O PostgreSQL do serviço fica exposto na porta `5437` e a API diretamente na porta `8005` (roteada via API Gateway em `/api/v1/pacientes` na porta `8000`). A migração Alembic (`alembic upgrade head`) é aplicada automaticamente na inicialização do container.
## Executar Localmente
Requer Python 3.11+ e PostgreSQL 15+:
```powershell
cd backend/pacientes-service
$env:DATABASE_URL = "postgresql+asyncpg://pacientes_user:pacientes_pass@localhost:5437/pacientes_db"
$env:JWT_SECRET_KEY = "changeme-super-secret"
pip install -e ".[test]"
alembic upgrade head
uvicorn src.main:app --reload --port 8005
```
Documentação interativa (Swagger): `http://localhost:8005/docs` | Health check: `http://localhost:8005/health`.
## Autorização e Perfis de Acesso
Os tokens devem ser JWT assinados com `HS256` por padrão e conter `sub` (ou `user_id` como UUID da conta) e `role` (ou `perfil`).
* **Perfis de Leitura (`ROLES_LEITURA`):** `admin`, `administrador`, `atendente`, `recepcao`, `recepção`, `profissional` — podem listar e consultar qualquer cadastro de paciente.
* **Perfis de Escrita (`ROLES_ESCRITA`):** `admin`, `administrador`, `atendente`, `recepcao`, `recepção` — podem cadastrar, editar dados completos e inativar registros de pacientes.
* **Paciente (`paciente`):** acessa apenas o próprio cadastro (`/me` ou `/{paciente_id}` vinculado ao seu `user_account_id`) e pode atualizar exclusivamente dados de contato (`telefone_principal`, `telefone_secundario`, `email`, `endereco`, `contato_emergencia`).
* **Serviço Interno (`service` / `servico` / `serviço`):** acesso exclusivo à consulta interna por vínculo de conta (`/by-user/{user_account_id}`).
> **Nota de segurança:** Configure uma chave `JWT_SECRET_KEY` forte fora do ambiente de desenvolvimento local.
## Principais Endpoints
* `GET /health` — Verificação de saúde do serviço (`{"status": "ok", "servico": "pacientes"}`)
* `POST /api/v1/pacientes` — Cadastra um novo paciente com validação de CPF (`HTTP 201`, restrito a `ROLES_ESCRITA`)
* `GET /api/v1/pacientes` — Lista pacientes com suporte a filtro textual (`busca`), status (`ativo`) e paginação (`page`, `limit`) (restrito a `ROLES_LEITURA`)
* `GET /api/v1/pacientes/me` — Retorna o cadastro vinculado ao usuário autenticado (`HTTP 404` caso não haja vínculo)
* `GET /api/v1/pacientes/{paciente_id}` — Busca os dados de um paciente específico (equipe clínica ou o próprio paciente)
* `PUT /api/v1/pacientes/{paciente_id}` — Atualiza cadastro completo (equipe de escrita) ou apenas dados de contato (próprio paciente)
* `PATCH /api/v1/pacientes/{paciente_id}/inativar` — Inativa logicamente o cadastro do paciente (`ativo = false`, restrito a `ROLES_ESCRITA`)
* `GET /api/v1/pacientes/by-user/{user_account_id}` — Consulta interna pelo UUID da conta de autenticação (restrito a tokens de serviço)
## Como Executar os Testes Automatizados
**Via Docker Compose:**
```powershell
docker compose exec pacientes-service pytest -v
```
**Localmente:**
```powershell
pip install -e ".[test]"
pytest -v
```
