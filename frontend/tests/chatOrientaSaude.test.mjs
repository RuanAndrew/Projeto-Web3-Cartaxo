import test from "node:test";
import assert from "node:assert/strict";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function normalizarUuid(valor, prefixo = "11111111-1111-4111-8111-") {
  const texto = String(valor || "").trim();
  if (UUID_REGEX.test(texto)) return texto;
  if (/^\d+$/.test(texto)) {
    return `${prefixo}${texto.padStart(12, "0")}`;
  }
  return texto;
}

function ePedidoAgendamento(pedido) {
  const ferramenta = String(pedido?.ferramenta || "").toLowerCase();
  const args = pedido?.argumentos || {};
  return (
    ferramenta.includes("agend") ||
    Boolean(args.profissional_id || args.profissionalId || args.data_hora || (args.data && args.horario))
  );
}

function montarDataHoraIso(args = {}) {
  if (args.data_hora) {
    const dt = new Date(args.data_hora);
    if (!Number.isNaN(dt.getTime())) return dt.toISOString();
  }
  if (args.data) {
    const hora = String(args.horario || "08:00").trim();
    const normalizada = hora.length === 5 ? `${hora}:00` : hora;
    const dt = new Date(`${String(args.data).trim()}T${normalizada}`);
    if (!Number.isNaN(dt.getTime())) return dt.toISOString();
  }
  return null;
}

async function criarAgendamentoViaChat({ apiUrl, token, pacienteId, pedido, fetchFn }) {
  if (!pacienteId) {
    throw new Error("Sessão inválida: faça login novamente antes de confirmar o agendamento.");
  }

  const args = pedido?.argumentos || {};
  const profRaw = args.profissional_id || args.profissionalId;
  if (!profRaw) {
    throw new Error("Não foi possível identificar o profissional para o agendamento.");
  }

  const dataHoraIso = montarDataHoraIso(args);
  if (!dataHoraIso) {
    throw new Error("Data ou horário do agendamento inválidos ou ausentes.");
  }

  const payload = {
    paciente_id: normalizarUuid(pacienteId, "11111111-1111-4111-8111-"),
    profissional_id: normalizarUuid(profRaw, "22222222-2222-4222-8222-"),
    data_hora: dataHoraIso,
    duracao_minutos: Number(args.duracao_minutos) || 30,
    modalidade:
      String(args.modalidade || "presencial").toLowerCase() === "teleconsulta"
        ? "teleconsulta"
        : "presencial",
  };

  const resp = await fetchFn(`${apiUrl}/agendamentos`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(payload),
  });

  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data.detail || `Erro ao agendar (HTTP ${resp.status})`);
  }
  return data;
}

test("CT-01: identifica pedido de agendamento e ignora triagem simples", () => {
  assert.equal(ePedidoAgendamento({ ferramenta: "criar_agendamento", argumentos: {} }), true);
  assert.equal(
    ePedidoAgendamento({
      ferramenta: "acao",
      argumentos: { profissional_id: "2", data: "2026-12-15", horario: "10:00" },
    }),
    true
  );
  assert.equal(
    ePedidoAgendamento({ ferramenta: "orientacao_geral", argumentos: { sintoma: "dor de garganta" } }),
    false
  );
});

test("CT-02: normaliza UUIDs e monta data_hora em ISO-8601", () => {
  assert.equal(normalizarUuid("5", "22222222-2222-4222-8222-"), "22222222-2222-4222-8222-000000000005");
  const iso = montarDataHoraIso({ data: "2026-12-15", horario: "14:30" });
  assert.ok(iso && iso.includes("2026-12-15"));
  assert.equal(montarDataHoraIso({}), null);
});

test("CT-03: envia POST /agendamentos com payload esperado na confirmação", async () => {
  let chamadaUrl = "";
  let chamadaOpcoes = null;

  const mockFetch = async (url, options) => {
    chamadaUrl = url;
    chamadaOpcoes = options;
    return {
      ok: true,
      status: 201,
      json: async () => ({ id: "ag-101", status: "agendado" }),
    };
  };

  const criado = await criarAgendamentoViaChat({
    apiUrl: "http://localhost:8000",
    token: "token-teste",
    pacienteId: "1",
    pedido: {
      ferramenta: "agendar_consulta",
      argumentos: {
        profissional_id: "3",
        data: "2026-12-18",
        horario: "09:00",
        modalidade: "presencial",
      },
    },
    fetchFn: mockFetch,
  });

  const corpoEnviado = JSON.parse(chamadaOpcoes.body);
  assert.equal(chamadaUrl, "http://localhost:8000/agendamentos");
  assert.equal(chamadaOpcoes.method, "POST");
  assert.equal(chamadaOpcoes.headers.Authorization, "Bearer token-teste");
  assert.equal(corpoEnviado.paciente_id, "11111111-1111-4111-8111-000000000001");
  assert.equal(corpoEnviado.profissional_id, "22222222-2222-4222-8222-000000000003");
  assert.equal(corpoEnviado.duracao_minutos, 30);
  assert.equal(corpoEnviado.modalidade, "presencial");
  assert.equal(criado.id, "ag-101");
});

test("CT-04: propaga erro HTTP e falha de timeout sem quebrar", async () => {
  await assert.rejects(
    () =>
      criarAgendamentoViaChat({
        apiUrl: "http://localhost:8000",
        token: "token-teste",
        pacienteId: "1",
        pedido: {
          ferramenta: "agendar_consulta",
          argumentos: { profissional_id: "3", data_hora: "2026-12-18T09:00:00Z" },
        },
        fetchFn: async () => ({
          ok: false,
          status: 409,
          json: async () => ({ detail: "Conflito de horário" }),
        }),
      }),
    /Conflito de horário/
  );

  const erroTimeout = new Error("The operation was aborted");
  erroTimeout.name = "AbortError";

  await assert.rejects(
    () =>
      criarAgendamentoViaChat({
        apiUrl: "http://localhost:8000",
        token: "token-teste",
        pacienteId: "1",
        pedido: {
          ferramenta: "agendar_consulta",
          argumentos: { profissional_id: "3", data_hora: "2026-12-18T09:00:00Z" },
        },
        fetchFn: async () => {
          throw erroTimeout;
        },
      }),
    (err) => err.name === "AbortError"
  );
});
