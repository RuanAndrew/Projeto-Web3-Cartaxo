# auth-service — Serviço de Autenticação e Usuários

Microsserviço responsável pela **autenticação**, pelos **perfis de acesso** e pelas
**permissões dos usuários** da clínica multiprofissional.

Porta exposta em desenvolvimento: **8001** (container escuta 8000).

## Perfis de acesso (perfis de usuário)

Cada perfil é um tipo de usuário separado — não existe "atendente com permissão de admin".
O sistema identifica o perfil pelas credenciais no login, sem escolha no frontend.

| Perfil | O que pode |
|---|---|
| `PACIENTE` | Marcar consultas e consultar as **próprias** informações (agendamentos, documentos liberados). |
| `PROFISSIONAL` | Marcar consultas e realizar as atividades referentes a consultas médicas (agenda, atendimento, prontuário, receitas/exames). |
| `ATENDENTE` | Cadastrar pacientes e inativar/reativar **contas de pacientes** (sincronização com a ficha clínica). |
| `ADMIN` | Gerencia usuários (exceto criar outro `ADMIN` pela API), profissionais, atendentes e especialidades; consulta a auditoria. |

Matriz de cadastro em `POST /auth/register`:

| Quem cadastra | Perfis permitidos |
|---|---|
| `ADMIN` | `PROFISSIONAL`, `ATENDENTE`, `PACIENTE` |
| `ATENDENTE` | `PACIENTE` |

O perfil viaja **dentro do JWT** (claim `perfil`), para que os demais microsserviços
validem acesso sem chamadas de rede (RNF05 do escopo).

## Status de desenvolvimento

- **Etapa 1 — Fundação**: estrutura DDD, configuração central, `/health`, Alembic (async), Redis e PostgreSQL conectados. (OK)
- **Etapa 2 — Domínio e persistência**: tabela `usuarios` (migration 0001) e seed idempotente do ADMIN. (OK)
- **Etapa 3 — Núcleo de autenticação**: `POST /auth/register`, `POST /auth/login` (JWT), `GET /auth/me`, `POST /auth/logout` (revogação via Redis) e `POST /auth/refresh` (rotação). (OK)
- **Etapa 4 — RBAC + integração**: `/auth/validate`, rota `auth` no api-gateway (rotas públicas de login/refresh/primeiro acesso/autocadastro), login real no frontend com direcionamento por perfil. (OK)
- **Etapa 5 — Gestão de usuários**: listagem/filtros, ativação/inativação, redefinição de senha, CPF validado, matriz de cadastro por perfil e gestão restrita ao ADMIN. (OK)
- **Etapa 6 — Recuperação/redefinição de senha (RF30)**: pausada. O sistema ainda não envia e-mails reais; a redefinição existe apenas para usuário autenticado (`PATCH /auth/me`) e para o ADMIN (reset de senha).
- **Etapa 7 — Eventos RabbitMQ e auditoria**: exchange `clinica.eventos` e trilha `auditoria_eventos` com consulta restrita ao ADMIN. (OK)
- **Etapa 8 — Endurecimento**: rate limit no login, CI no GitHub Actions e proteção contra segredo JWT padrão fora de desenvolvimento. (OK; rotação de segredo em produção continua manual)

## Estrutura (DDD/Clean Code, padrão dos demais serviços)

```
backend/auth-service/
├── alembic/            # migrações (env.py async; versões a partir da Etapa 2)
├── src/
│   ├── api/            # routers e dependências de autenticação (Etapa 3+)
│   ├── application/    # casos de uso / serviços de aplicação (Etapa 2+)
│   ├── core/           # configuração central (pydantic-settings)
│   ├── domain/         # entidades e modelos ORM (Etapa 2+)
│   ├── infrastructure/ # banco (SQLAlchemy async), cache (Redis)
│   └── main.py         # app FastAPI, lifespan, CORS e /health
├── Dockerfile
├── alembic.ini
└── requirements.txt
```

## Variáveis de ambiente

Todas já definidas no `docker-compose.yml` da raiz e no `.env` do projeto
(pydantic-settings as lê automaticamente; abaixo os valores locais de dev):

| Variável | Uso |
|---|---|
| `DATABASE_URL` | PostgreSQL (`postgresql+asyncpg://auth_user:auth_pass@auth-db:5432/auth_db` no container). |
| `REDIS_URL` | Redis central (`redis://redis:6379/0` — banco lógico 0, exclusivo do auth). |
| `RABBITMQ_URL` | Eventos: o auth publica alterações de usuário e consome eventos de pacientes/profissionais (ver `docs/eventos.md`). |
| `JWT_SECRET_KEY` / `JWT_ALGORITHM` | Chave compartilhada com api-gateway e documentos-service. |
| `JWT_ACCESS_TOKEN_EXPIRE_MINUTES` / `JWT_REFRESH_TOKEN_EXPIRE_DAYS` | Vida dos tokens (Etapa 3). |
| `ENVIRONMENT` | `development` (padrão) habilita os seeds de contas de teste; qualquer outro valor exige `JWT_SECRET_KEY` forte. |

Defaults locais (sem Docker): banco `localhost:5433`, Redis `localhost:6379`, CORS `http://localhost:5173`.

## Como rodar (desenvolvimento)

Na raiz do projeto:

```bash
docker compose up -d --build auth-db rabbitmq redis auth-service
```

> O auth-service depende do auth-db, redis e rabbitmq saudáveis (`depends_on`
> com healthcheck), então o Compose já sobe as dependências necessárias.

## Como testar manualmente

```bash
# 1. Todos os containers saudáveis?
docker compose ps
# (auth-db, redis, rabbitmq e auth-service devem estar "Up" ou "healthy")

# 2. /health deve responder 200 com database=true e redis=true
curl http://localhost:8001/health

# 3. Documentação interativa da API (Swagger UI)
# abra no navegador: http://localhost:8001/docs

# 4. Verificar o banco diretamente
docker compose exec auth-db psql -U auth_user -d auth_db -c "SELECT version();"

# 5. Verificar o Redis
docker compose exec redis redis-cli ping   # PONG

# 6. Logs em tempo real
docker compose logs -f auth-service        # Ctrl+C para sair

# 7. Guardar só o auth-service (infra pode ficar de pé)
docker compose stop auth-service
```

## Endpoints

| Método | Rota | Quem usa | Descrição |
|---|---|---|---|
| `POST` | `/auth/register` | `ADMIN` / `ATENDENTE` (conforme matriz) | Cria usuário com hash bcrypt; CPF obrigatório e validado para `PACIENTE`. |
| `POST` | `/auth/login` | público | Valida credenciais e emite **access token (JWT, claim de perfil)** + **refresh opaco** (Redis). Conta inativa → 403; excesso de tentativas → 429. |
| `GET` | `/auth/me` | autenticado | Dados do usuário do token (consulta fresca no banco). |
| `PATCH` | `/auth/me` | autenticado | Atualiza o próprio e-mail/senha (exige a senha atual). |
| `GET` | `/auth/validate` | autenticado | Introspecção do token para outros serviços (401/403 aplicam as mesmas regras). |
| `POST` | `/auth/logout` | autenticado | Revoga access (denylist por `jti`) e o refresh informado. |
| `POST` | `/auth/refresh` | com refresh token | Troca o refresh por um novo par (**uso único** — rotação). |
| `POST` | `/auth/primeiro-acesso` | público | Ativa a conta de paciente pré-cadastrado (CPF + nascimento). |
| `POST` | `/auth/autocadastro-paciente` | público | Autocadastro completo do paciente (cria conta + ficha). |
| `GET` | `/auth/usuarios` | `ADMIN` | Lista/filtra contas. |
| `PATCH` | `/auth/usuarios/{id}/status` | `ADMIN` (qualquer) / `ATENDENTE` (só `PACIENTE`) | Ativa/inativa conta e revoga refresh tokens. |
| `PATCH` | `/auth/usuarios/{id}/senha` | `ADMIN` | Redefine a senha de outra conta. |
| `DELETE` | `/auth/usuarios/{id}` | `ADMIN` | Exclui definitivamente uma conta (não pode ser ADMIN nem a própria). |
| `GET` | `/auth/auditoria` | `ADMIN` | Consulta a trilha de auditoria. |

## Sincronização entre serviços

O auth consome os eventos `paciente.#` e `profissional.#` e mantém nome,
e-mail, CPF e status da conta espelhados com a ficha clínica e o cadastro do
profissional. Alterações feitas no auth (`/auth/me`, ativação/inativação) são
publicadas para os demais serviços. Contrato completo em
[`docs/eventos.md`](../../docs/eventos.md).

Todas as rotas `/auth` são expostas pelo **API Gateway** em `http://localhost:8000/auth/*`
(Fase: `login` e `refresh` são públicos no gateway; as demais exigem JWT válido).

Credenciais iniciais criadas pelo **seed** (todas de desenvolvimento; idempotente —
nascem só se ainda não existirem):

| Perfil | E-mail | Senha |
|---|---|---|
| `ADMIN` | `admin@clinica.dev` | `admin123` |
| `PROFISSIONAL` | `profissional@clinica.dev` | `prof123` |
| `ATENDENTE` | `atendente@clinica.dev` | `atende123` |
| `PACIENTE` | `paciente@clinica.dev` | `paciente123` |

Sobrescreva com `ADMIN_EMAIL`/`ADMIN_SENHA`, `PROFISSIONAL_EMAIL`/`PROFISSIONAL_SENHA`,
`ATENDENTE_EMAIL`/`ATENDENTE_SENHA` e `PACIENTE_EMAIL`/`PACIENTE_SENHA` no `.env`
da raiz antes de trocar de ambiente. **Os seeds só rodam quando `ENVIRONMENT=development`.**

## Testes

```bash
# com a stack no ar
docker compose exec auth-service python -m pytest tests -q
```

A suíte cobre login (válido, senha errada, conta inativa), rotas protegidas sem token,
RBAC por perfil, matriz de cadastro, validação de CPF, duplicidade, rotação de refresh,
logout com denylist, rate limit, auditoria, eventos e sincronização entre serviços.

## Terceirização de responsabilidades
- O **schema do banco** será gerenciado pelo Alembic a partir da Etapa 2
  (`alembic upgrade head`), não com `create_all`.
- A **validação local de JWT** no api-gateway e documentos-service já usa o
  mesmo `JWT_SECRET_KEY`; nenhum desses serviços precisa mudar para aceitar
  os tokens que este serviço passará a emitir.
