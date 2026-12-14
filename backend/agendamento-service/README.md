# Microsserviço de Agendamentos (`agendamento-service`)

Responsável pelo gerenciamento de agendamentos presenciais e teleconsultas, prevenção de conflitos de horário com lock transacional (`pg_advisory_xact_lock`), controle de status (`agendado`, `aguardando`, `em_andamento`, `concluido`, `cancelado`, `nao_compareceu`, `remarcado`), geração/vínculo de salas virtuais de teleconsulta, cancelamento automático de pendências de datas passadas e trilha de auditoria.

## Tecnologias
- **FastAPI** + **Uvicorn** (Python 3.11)
- **SQLAlchemy 2.0 (Async)** + **AsyncPG** + **PostgreSQL 15**
- **Alembic** para versionamento de schema (`UUID v4`)
- **Pytest** + **HTTPX** para testes automatizados

## Variáveis de Ambiente
| Variável | Descrição | Valor Padrão |
| :--- | :--- | :--- |
| `DATABASE_URL` | String de conexão PostgreSQL (`postgresql+asyncpg://...`) | Definida no `docker-compose.yml` |
| `JWT_SECRET_KEY` | Chave secreta compartilhada com o `auth-service` | Definida no `docker-compose.yml` |
| `JWT_ALGORITHM` | Algoritmo de assinatura do token JWT | `HS256` |

## Como Executar (Docker Compose)
Na raiz do repositório:
```bash
docker compose up -d --build agendamento-service
```
Na inicialização do container, o comando `alembic upgrade head` aplica automaticamente todas as migrações pendentes antes de subir o servidor na porta `8002` (roteado via API Gateway na porta `8000`).

## Como Executar os Testes Automatizados
```bash
docker compose exec agendamento-service pytest -v
```

## Principais Endpoints
- `GET /` — Status básico do microsserviço
- `GET /health` — Verificação de saúde do serviço
- `POST /agendamentos` — Cria agendamento presencial ou teleconsulta (`HTTP 201`), gerando sala Jitsi Meet automaticamente quando `modalidade="teleconsulta"` e nenhum link é enviado
- `GET /agendamentos` — Lista agendamentos filtrados pelo perfil autenticado (`PACIENTE`, `PROFISSIONAL`, `ADMIN`/`ATENDENTE`) e cancela automaticamente pendências de datas anteriores
- `GET /agendamentos/profissionais/{profissional_id}/ocupados` — Lista horários ocupados de um profissional (com filtro opcional `data=YYYY-MM-DD`)
- `GET /agendamentos/{agendamento_id}` — Busca um agendamento específico respeitando as regras de acesso
- `PATCH /agendamentos/{agendamento_id}/remarcar` — Marca o agendamento atual como `remarcado` e cria um novo agendamento com verificação de conflito
- `PATCH /agendamentos/{agendamento_id}/teleconsulta` — Registra ou atualiza o link da sala virtual de teleconsulta
- `PATCH /agendamentos/{agendamento_id}/aguardando` — Marca paciente em espera
- `PATCH /agendamentos/{agendamento_id}/concluir` — Marca consulta como concluída (`PROFISSIONAL` ou `ADMIN`)
- `PATCH /agendamentos/{agendamento_id}/nao-compareceu` — Registra ausência do paciente
- `PATCH /agendamentos/{agendamento_id}/cancelar` — Cancela o agendamento
- `PATCH /agendamentos/{agendamento_id}/reativar` — Reativa/reabre agendamento para `agendado` (equipe clínica, bloqueado para datas passadas)
- `DELETE /agendamentos/{agendamento_id}` — Exclui o agendamento permanentemente (`HTTP 204`, bloqueado para pacientes e datas passadas)

## Telas do Frontend Integradas
- `frontend/src/pages/Agenda.jsx` — Gestão de agenda clínica (profissionais e atendentes), consulta de horários ocupados, teleconsultas, conclusão, ausência (`nao_compareceu`), cancelamento e reabertura.
- `frontend/src/pages/Portal.jsx` — Área do paciente com visualização de consultas, acesso à sala de teleconsulta, agendamento, remarcação e cancelamento.
- `frontend/src/pages/Prontuario.jsx` — Consulta de atendimentos do paciente e conclusão de atendimento em andamento.