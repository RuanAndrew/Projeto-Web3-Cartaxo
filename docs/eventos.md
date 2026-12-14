# Eventos entre microsserviços

Comunicação assíncrona via **RabbitMQ** para manter os dados de usuário
sincronizados entre o `auth-service` e os serviços de domínio, sem depender do
frontend.

## Exchange e envelope

- Exchange: `clinica.eventos` (topic, durável).
- Exchange de descarte: `clinica.eventos.dlq` (fanout, durável).

```json
{
  "evento_id": "uuid",
  "tipo": "paciente.atualizado",
  "versao": 1,
  "ocorrido_em": "2026-12-14T10:00:00+00:00",
  "origem": "pacientes-service",
  "dados": {
    "user_account_id": "uuid",
    "paciente_id": "uuid",
    "campos": { "nome": "...", "email": "...", "cpf": "...", "ativo": true }
  }
}
```

O `routing_key` é o `tipo` do evento.

## Catálogo

| Origem | Eventos |
|---|---|
| `auth-service` | `usuario.atualizado`, `usuario.inativado`, `usuario.reativado`, `usuario.excluido`, `usuario.criado`, `usuario.login`, `usuario.senha_redefinida` |
| `pacientes-service` | `paciente.criado`, `paciente.atualizado`, `paciente.inativado`, `paciente.reativado` |
| `ms-profissionais` | `profissional.criado`, `profissional.atualizado`, `profissional.excluido` |

## Filas e bindings

| Serviço | Fila | Bindings | DLQ |
|---|---|---|---|
| auth | `auth.sync.usuarios` | `paciente.#`, `profissional.#` | `auth.sync.usuarios.dlq` |
| pacientes | `pacientes.sync.usuarios` | `usuario.atualizado`, `usuario.inativado`, `usuario.reativado` | `pacientes.sync.usuarios.dlq` |
| profissionais | `profissionais.sync.usuarios` | `usuario.atualizado`, `usuario.inativado`, `usuario.reativado` | `profissionais.sync.usuarios.dlq` |

`usuario.excluido` **não** é consumido pelos domínios: a exclusão da conta no
auth não deve apagar a ficha clínica ou o profissional.

## Regras de consistência

- **Idempotência:** aplicar o mesmo evento duas vezes produz o mesmo resultado.
- **Evento antigo:** o auth guarda `sincronizado_em` por usuário e descarta
  eventos com `ocorrido_em` anterior (last-write-wins).
- **Sem loop:** ao aplicar um evento de espelho, o consumidor não republica.
- **Conflito de unicidade** (e-mail/CPF já usado): a alteração é descartada e o
  auth registra `usuario.sincronizacao_conflito` na auditoria.
- **Falha do broker:** publicação e consumo não derrubam os serviços; mensagens
  rejeitadas vão para a DLQ.

## Propriedade dos dados

| Campo | Dono | Espelho |
|---|---|---|
| `email` (login = contato) | auth e domínios (bidirecional) | todos |
| `nome` | pacientes / profissionais | auth |
| `cpf` | pacientes | auth |
| nascimento, telefone, endereço, sexo | pacientes | — |
| registro, especialidades, disponibilidade | profissionais | — |
| senha, perfil | auth | — |
| `ativo` | auth e domínios (bidirecional) | todos |

## Como verificar

```bash
# filas e consumidores
docker compose exec rabbitmq rabbitmqctl list_queues name consumers

# logs dos consumidores
docker compose logs auth-service pacientes-service ms-profissionais | grep consumidor
```
