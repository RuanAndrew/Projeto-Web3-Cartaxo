# `auth-service` — Serviço de Autenticação e Usuários
Microsserviço responsável pela **autenticação**, pelos **perfis de acesso**, pelo **ciclo de vida de contas** (autocadastro e primeiro acesso de pacientes) e pelas **permissões dos usuários** da clínica multiprofissional.
Porta exposta em desenvolvimento: **8001** (container escuta `8000`).
---
## Perfis de Acesso
| Perfil | Permissões e Escopo |
|---|---|
| `PACIENTE` | Marca consultas, consulta as **próprias** informações (agendamentos, documentos liberados) e gerencia suas credenciais. |
| `PROFISSIONAL` | Gerencia agenda, atendimentos, prontuários, receitas e exames. |
| `ATENDENTE` | Marca consultas e cadastra pacientes. **Somente com permissão especial concedida pelo administrador** cadastra profissionais e outros atendentes. |
| `ADMIN` | Superusuário: gerencia todos os usuários, status de contas e concede/remove permissão especial de atendentes. |
As permissões viajam **dentro do JWT** (claims de perfil e permissão), permitindo que os demais microsserviços validem acesso localmente sem chamadas de rede (RNF05).
---
## Estrutura do Projeto
```text
backend/auth-service/
├── alembic/            # Migrações assíncronas do banco PostgreSQL
├── src/
│   ├── api/            # Routers (/auth) e dependências de autenticação/RBAC
│   ├── application/    # Casos de uso / serviços de aplicação
│   ├── core/           # Configuração central (pydantic-settings) e segurança (JWT/bcrypt)
│   ├── domain/         # Entidades e modelos ORM (Usuario, PerfilUsuario, StatusUsuario)
│   ├── infrastructure/ # Banco (SQLAlchemy async), cache/denylist (Redis) e seeds
│   └── main.py         # App FastAPI, lifespan, CORS e /health
├── tests/
│   └── test_auth.py    # Suíte de testes automatizados (Pytest + HTTPX)
├── Dockerfile
├── alembic.ini
└── requirements.txt
```
---
## Variáveis de Ambiente
Definidas no `docker-compose.yml` da raiz e no `.env` do projeto:
| Variável | Uso |
|---|---|
| `DATABASE_URL` | PostgreSQL (`postgresql+asyncpg://auth_user:auth_pass@auth-db:5432/auth_db` no container). |
| `REDIS_URL` | Redis central (`redis://redis:6379/0` — banco lógico 0, exclusivo para refresh tokens e denylist). |
| `RABBITMQ_URL` | Mensageria para eventos assíncronos. |
| `JWT_SECRET_KEY` / `JWT_ALGORITHM` | Chave e algoritmo (`HS256`) compartilhados com o `api-gateway` e demais microsserviços. |
| `JWT_ACCESS_TOKEN_EXPIRE_MINUTES` / `JWT_REFRESH_TOKEN_EXPIRE_DAYS` | Tempo de expiração dos tokens de acesso e refresh. |
| `PACIENTES_SERVICE_URL` | URL interna para consulta/vínculo de fichas no primeiro acesso e autocadastro de pacientes. |
Defaults locais (sem Docker): banco `localhost:5433`, Redis `localhost:6379`, CORS `http://localhost:5173`.
---
## Como Executar (Desenvolvimento)
Na raiz do repositório:
```bash
docker compose up -d --build auth-db rabbitmq redis auth-service
```
> O `auth-service` aguarda `auth-db`, `redis` e `rabbitmq` saudáveis (`depends_on` com healthcheck) antes de iniciar. Na inicialização (`lifespan`), os seeds idempotentes do `ADMIN` e dos usuários genéricos de desenvolvimento são executados automaticamente.
---
## Principais Endpoints
Todas as rotas `/auth/*` são expostas pelo **API Gateway** em `http://localhost:8000/auth/*` (ou diretamente em `http://localhost:8001`).
### Infraestrutura e Saúde
| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| `GET` | `/health` | Público | Verifica conectividade com PostgreSQL (`SELECT 1`) e Redis (`PING`). Retorna `200` (`status: "ok"`) mesmo se apenas o Redis estiver indisponível (`redis: false`), ou `503` (`status: "degradado"`) se o banco estiver fora. |
### Autenticação e Sessão
| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| `POST` | `/auth/login` | Público | Valida e-mail e senha (`bcrypt`), emitindo **access token (JWT)** e **refresh token opaco** (armazenado no Redis). Contas inativas são bloqueadas. |
| `POST` | `/auth/refresh` | Público (com refresh token) | Rotaciona o refresh token (**uso único**), emitindo um novo par de tokens. |
| `POST` | `/auth/logout` | Autenticado | Revoga o access token atual (denylist por `jti` no Redis) e invalida o refresh token informado. |
| `GET` | `/auth/validate` | Autenticado | Introspecção/validação de token para integração entre serviços. |
### Conta Própria e Fluxos de Paciente
| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| `GET` | `/auth/me` | Autenticado | Retorna os dados atualizados do usuário autenticado. |
| `PATCH` | `/auth/me` | Autenticado | Atualiza dados/senha do próprio usuário; ao alterar a senha, revoga todos os refresh tokens ativos. |
| `POST` | `/auth/primeiro-acesso` | Público | Ativa conta para paciente já cadastrado na recepção mediante validação de **CPF + data de nascimento** no `pacientes-service`. Desfaz a conta caso o vínculo remoto falhe (`502`). |
| `POST` | `/auth/autocadastro-paciente` | Público | Cria simultaneamente a conta de acesso (`PACIENTE`) e a ficha cadastral no `pacientes-service`. Aplica compensação (rollback da conta) caso o serviço de pacientes falhe (`503`). |
### Administração de Usuários
| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| `POST` | `/auth/register` | `ADMIN` / `ATENDENTE` (com permissão) | Cria novos usuários conforme hierarquia de perfis. |
| `PATCH` | `/auth/usuarios/{usuario_id}/status` | `ADMIN` | Ativa ou inativa uma conta (bloqueia auto-inativação com `400`). Ao inativar, revoga imediatamente todas as sessões/refresh tokens do usuário. |
---
## Credenciais Iniciais (Seed de Desenvolvimento)
Criadas automaticamente de forma idempotente caso ainda não existam no banco:
| Perfil | E-mail | Senha |
|---|---|---|
| `ADMIN` | `admin@clinica.dev` | `admin123` |
| `PROFISSIONAL` | `profissional@clinica.dev` | `prof123` |
| `ATENDENTE` | `atendente@clinica.dev` | `atende123` |
| `PACIENTE` | `paciente@clinica.dev` | `paciente123` |
*(Sobrescreva via `ADMIN_EMAIL`/`ADMIN_SENHA`, `PROFISSIONAL_EMAIL`/`PROFISSIONAL_SENHA`, `ATENDENTE_EMAIL`/`ATENDENTE_SENHA` e `PACIENTE_EMAIL`/`PACIENTE_SENHA` no `.env` da raiz.)*
---
## Como Executar os Testes Automatizados
A suíte de testes (`tests/test_auth.py`) valida login, bloqueios e compensações de primeiro acesso e autocadastro, inativação com revogação de sessões, troca de senha e healthcheck degradado/saudável.
**Via Docker Compose:**
```bash
docker compose exec auth-service pytest -v
```
**Localmente:**
```bash
cd backend/auth-service
pytest -v
```
