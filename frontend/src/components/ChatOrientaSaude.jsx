import { useState } from "react";
import {
  garantirSessaoValida,
  lerPayload,
  obterPacienteId,
  obterToken,
  removerToken,
} from "../utils/auth.js";

const API_URL = (import.meta.env.VITE_API_URL || "http://localhost:8000").replace(/\/$/, "");
const AGENTE_API_URL = (import.meta.env.VITE_ORIENTA_API_URL || "http://localhost:8010").replace(/\/$/, "");
const TIMEOUT_MS = 45000;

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
    Boolean(args.profissional_id || args.data_hora || (args.data && args.horario))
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

function formatarResumoPedido(pedido) {
  const args = pedido?.argumentos || {};
  const dataIso = montarDataHoraIso(args);
  const dataFormatada = dataIso
    ? new Date(dataIso).toLocaleString("pt-BR", {
        dateStyle: "short",
        timeStyle: "short",
      })
    : args.data_hora || "-";

  return {
    especialidade: args.especialidade || "Consulta clínica",
    dataHora: dataFormatada,
    duracao: args.duracao_minutos ? `${args.duracao_minutos} min` : "30 min",
    modalidade:
      String(args.modalidade || "presencial").toLowerCase() === "teleconsulta"
        ? "Teleconsulta"
        : "Presencial",
    motivo: args.motivo_triagem || args.motivo || null,
  };
}

function formatarErroChat(err, contexto = "envio") {
  if (err?.name === "AbortError") {
    return contexto === "confirmacao"
      ? "Tempo esgotado ao confirmar a ação. Verifique sua aba de consultas antes de tentar novamente para não duplicar."
      : "O OrientaSaúde demorou mais que o esperado para responder. Tente enviar novamente em instantes.";
  }
  const msg = String(err?.message || "").toLowerCase();
  if (msg.includes("failed to fetch") || msg.includes("networkerror") || msg.includes("load failed")) {
    return "Não foi possível conectar ao serviço do OrientaSaúde no momento. Verifique se o assistente está disponível e tente novamente.";
  }
  return err?.message || (
    contexto === "confirmacao"
      ? "Não foi possível concluir a confirmação agora. Tente novamente em instantes."
      : "Não foi possível processar sua mensagem agora. Tente novamente em instantes."
  );
}

async function fetchComTimeout(url, options = {}, timeoutMs = TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchClinicaComSessao(url, options = {}) {
  let token = obterToken() || (await garantirSessaoValida());
  const montarHeaders = (t) => ({
    ...(options.headers || {}),
    ...(t ? { Authorization: `Bearer ${t}` } : {}),
  });

  let response = await fetchComTimeout(url, {
    ...options,
    headers: montarHeaders(token),
  });

  if (response.status === 401) {
    removerToken();
    token = await garantirSessaoValida();
    if (token) {
      response = await fetchComTimeout(url, {
        ...options,
        headers: montarHeaders(token),
      });
    }
  }

  return response;
}

export default function ChatOrientaSaude() {
  const [aberto, setAberto] = useState(false);
  const [mensagem, setMensagem] = useState("");
  const [carregando, setCarregando] = useState(false);
  const [historico, setHistorico] = useState([
    {
      autor: "agente",
      texto: "Olá! Sou o OrientaSaúde. Conte seus sintomas ou como posso ajudar com seus agendamentos na clínica.",
    },
  ]);
  const [pausaConfirmacao, setPausaConfirmacao] = useState(null);

  const [threadId] = useState(
    () =>
      `sessao-${
        globalThis.crypto?.randomUUID?.() ||
        `${Date.now()}-${Math.random().toString(36).slice(2)}`
      }`
  );

  const obterDadosSessao = async () => {
    const token = (await garantirSessaoValida()) || obterToken() || "";
    const usuarioRaw = sessionStorage.getItem("clinica.usuario");
    let usuario = {};
    try {
      if (usuarioRaw) usuario = JSON.parse(usuarioRaw);
    } catch {
      usuario = {};
    }
    const payload = token ? lerPayload(token) : null;
    const pacienteId = obterPacienteId() || usuario.id || payload?.sub || null;
    return { token, usuario, pacienteId };
  };

  const enviarMensagem = async (e) => {
    e.preventDefault();
    if (!mensagem.trim() || carregando) return;

    const textoUsuario = mensagem.trim();
    setMensagem("");
    setHistorico((prev) => [...prev, { autor: "usuario", texto: textoUsuario }]);
    setCarregando(true);

    const { token, usuario, pacienteId } = await obterDadosSessao();

    try {
      const resp = await fetchComTimeout(`${AGENTE_API_URL}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          thread_id: threadId,
          mensagem: textoUsuario,
          token_clinica: token,
          paciente_id: pacienteId,
          paciente_nome: usuario.nome || null,
          paciente_email: usuario.email || null,
        }),
      });

      const dados = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        setHistorico((prev) => [
          ...prev,
          {
            autor: "agente",
            texto: dados.detail || dados.resposta || `Erro do OrientaSaúde (HTTP ${resp.status}).`,
          },
        ]);
        return;
      }
      processarRespostaAgente(dados);
    } catch (err) {
      setPausaConfirmacao(null);
      const msg = formatarErroChat(err, "envio");
      setHistorico((prev) => [...prev, { autor: "agente", texto: msg }]);
    } finally {
      setCarregando(false);
    }
  };

  const efetivarAcoesPendentes = async (pedidos, pacienteId) => {
    const lista = pedidos || [];
    if (lista.length === 0) return [];

    const resultados = [];
    let houveAlteracao = false;

    for (const pedido of lista) {
      const ferramenta = String(pedido?.ferramenta || "").toLowerCase();
      const args = pedido?.argumentos || {};
      const acao = String(args.acao || "").toLowerCase();

      const eCancelar =
        acao === "cancelar" ||
        ferramenta.includes("cancel") ||
        (ferramenta.includes("remarcar_ou_cancelar") && acao !== "remarcar" && !args.nova_data_hora);

      const eRemarcar =
        acao === "remarcar" ||
        ferramenta.includes("remarc") ||
        (ferramenta.includes("remarcar_ou_cancelar") && Boolean(args.nova_data_hora));

      if (eCancelar || eRemarcar) {
        const agId = args.agendamento_id || args.agendamentoId || args.consulta_id || args.id;
        if (!agId) {
          throw new Error("Não foi possível identificar a consulta para concluir a ação.");
        }

        if (eCancelar) {
          let resp = await fetchClinicaComSessao(`${API_URL}/agendamentos/${agId}/cancelar`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
          });
          if (resp.status === 404 || resp.status === 405) {
            resp = await fetchClinicaComSessao(`${API_URL}/agendamentos/${agId}`, {
              method: "DELETE",
              headers: { "Content-Type": "application/json" },
            });
          }
          const data = await resp.json().catch(() => ({}));
          if (!resp.ok) {
            const detalhe =
              typeof data.detail === "string"
                ? data.detail
                : Array.isArray(data.detail)
                  ? data.detail.map((d) => d.msg).join(" ")
                  : `Não foi possível cancelar a consulta (HTTP ${resp.status}).`;
            throw new Error(detalhe);
          }
          houveAlteracao = true;
          resultados.push({
            tipo: "cancelamento",
            raw: data,
            texto: "• Consulta cancelada com sucesso.",
          });
          continue;
        }

        if (eRemarcar) {
          const novaIso = montarDataHoraIso({
            data_hora: args.nova_data_hora || args.data_hora,
            data: args.nova_data || args.data,
            horario: args.novo_horario || args.horario,
          });
          if (!novaIso) {
            throw new Error("Nova data ou horário da remarcação inválidos ou ausentes.");
          }

          const resp = await fetchClinicaComSessao(`${API_URL}/agendamentos/${agId}/remarcar`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ data_hora: novaIso }),
          });
          const data = await resp.json().catch(() => ({}));
          if (!resp.ok) {
            const detalhe =
              typeof data.detail === "string"
                ? data.detail
                : Array.isArray(data.detail)
                  ? data.detail.map((d) => d.msg).join(" ")
                  : `Não foi possível remarcar a consulta (HTTP ${resp.status}).`;
            throw new Error(detalhe);
          }
          houveAlteracao = true;
          const dtFmt = new Date(novaIso).toLocaleString("pt-BR");
          resultados.push({
            tipo: "remarcacao",
            raw: data,
            texto: `• Consulta remarcada para ${dtFmt}.`,
          });
          continue;
        }
      }

      if (ePedidoAgendamento(pedido)) {
        if (!pacienteId) {
          throw new Error("Sessão inválida: faça login novamente antes de confirmar o agendamento.");
        }
        const profRaw = args.profissional_id || args.profissionalId;
        if (!profRaw) {
          throw new Error("Não foi possível identificar o profissional para o agendamento.");
        }
        const dataHoraIso = montarDataHoraIso(args);
        if (!dataHoraIso) {
          throw new Error("Data ou horário do agendamento inválidos ou ausentes.");
        }

        const pacienteUuid = normalizarUuid(pacienteId, "11111111-1111-4111-8111-");
        const profissionalUuid = normalizarUuid(profRaw, "22222222-2222-4222-8222-");
        const duracao = Number(args.duracao_minutos) || 30;
        const modalidade =
          String(args.modalidade || "presencial").toLowerCase() === "teleconsulta"
            ? "teleconsulta"
            : "presencial";

        const resp = await fetchClinicaComSessao(`${API_URL}/agendamentos`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            paciente_id: pacienteUuid,
            profissional_id: profissionalUuid,
            data_hora: dataHoraIso,
            duracao_minutos: duracao,
            modalidade,
          }),
        });

        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          const detalhe =
            typeof data.detail === "string"
              ? data.detail
              : Array.isArray(data.detail)
                ? data.detail.map((d) => d.msg).join(" ")
                : `Não foi possível concluir o agendamento (HTTP ${resp.status}).`;
          throw new Error(detalhe);
        }

        houveAlteracao = true;
        const dt = data.data_hora ? new Date(data.data_hora).toLocaleString("pt-BR") : "";
        const mod = data.modalidade === "teleconsulta" ? "Teleconsulta" : "Presencial";
        resultados.push({
          tipo: "agendamento",
          raw: data,
          texto: `• ${mod}${dt ? ` em ${dt}` : ""}`,
        });
      }
    }

    if (houveAlteracao && typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("orientasaude:agendamento-criado", { detail: resultados })
      );
    }

    return resultados;
  };

  const responderConfirmacao = async (aprovado) => {
    setCarregando(true);
    const pedidosAtuais = pausaConfirmacao || [];
    const { token, pacienteId } = await obterDadosSessao();

    try {
      let acoesEfetivadas = [];
      if (aprovado) {
        acoesEfetivadas = await efetivarAcoesPendentes(pedidosAtuais, pacienteId);
      }

      const agendamentoCriado =
        acoesEfetivadas.find((item) => item.tipo === "agendamento")?.raw || null;

      let dados = {};
      let respOk = false;
      try {
        const resp = await fetchComTimeout(
          `${AGENTE_API_URL}/chat/confirmar`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              thread_id: threadId,
              aprovado,
              token_clinica: token,
              agendamento_criado: agendamentoCriado,
            }),
          },
          45000
        );
        respOk = resp.ok;
        dados = await resp.json().catch(() => ({}));
      } catch (confirmErr) {
        if (acoesEfetivadas.length === 0) {
          throw confirmErr;
        }
      }

      setPausaConfirmacao(null);

      if (acoesEfetivadas.length > 0) {
        const resumo = acoesEfetivadas.map((item) => item.texto).join("\n");
        const temAgendamento = acoesEfetivadas.some((item) => item.tipo === "agendamento");
        const cabecalho = temAgendamento
          ? "Consulta agendada com sucesso na clínica!"
          : "Ação concluída com sucesso na clínica!";

        setHistorico((prev) => [
          ...prev,
          {
            autor: "agente",
            texto: `${cabecalho}\n${resumo}`,
          },
        ]);
      } else if (!respOk) {
        setHistorico((prev) => [
          ...prev,
          {
            autor: "agente",
            texto: dados.detail || dados.resposta || "Não foi possível concluir a confirmação.",
          },
        ]);
      } else {
        processarRespostaAgente(dados);
      }
    } catch (err) {
      setPausaConfirmacao(null);
      const msg = formatarErroChat(err, "confirmacao");
      setHistorico((prev) => [...prev, { autor: "agente", texto: msg }]);
    } finally {
      setCarregando(false);
    }
  };

  const processarRespostaAgente = (dados) => {
    if (dados.aguardando_confirmacao && dados.pedidos_aprovacao?.length > 0) {
      setPausaConfirmacao(dados.pedidos_aprovacao);
      setHistorico((prev) => [
        ...prev,
        {
          autor: "agente",
          texto: "Por favor, confirme os dados abaixo antes de eu executar esta ação na clínica:",
          trajetoria: dados.trajetoria,
        },
      ]);
    } else {
      setHistorico((prev) => [
        ...prev,
        {
          autor: "agente",
          texto:
            dados.resposta ||
            dados.detail ||
            "Não consegui formular uma resposta agora. Pode reformular sua dúvida?",
          trajetoria: dados.trajetoria,
        },
      ]);
    }
  };

  const renderizarTextoFormatado = (texto) => {
    const linhas = String(texto || "").split("\n");
    return linhas.map((linha, idxLinha) => {
      const partes = linha.split(/(\*\*[^*]+\*\*)/g);
      return (
        <div key={idxLinha} style={{ minHeight: linha.trim() === "" ? "8px" : "auto" }}>
          {partes.map((parte, idxParte) => {
            if (parte.startsWith("**") && parte.endsWith("**") && parte.length > 4) {
              return <strong key={idxParte}>{parte.slice(2, -2)}</strong>;
            }
            return <span key={idxParte}>{parte}</span>;
          })}
        </div>
      );
    });
  };

  return (
    <div style={{ position: "fixed", bottom: "20px", right: "20px", zIndex: 1000 }}>
      {!aberto ? (
        <button
          onClick={() => setAberto(true)}
          style={{
            backgroundColor: "#2563eb",
            color: "#fff",
            border: "none",
            borderRadius: "999px",
            padding: "14px 22px",
            fontWeight: "bold",
            cursor: "pointer",
            boxShadow: "0 4px 12px rgba(0,0,0,0.15)",
          }}
        >
          💬 OrientaSaúde (Triagem & Agenda)
        </button>
      ) : (
        <div
          style={{
            width: "380px",
            height: "520px",
            backgroundColor: "#fff",
            borderRadius: "12px",
            boxShadow: "0 8px 24px rgba(0,0,0,0.2)",
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
            border: "1px solid #e5e7eb",
          }}
        >
          {/* Cabeçalho */}
          <div
            style={{
              backgroundColor: "#2563eb",
              color: "#fff",
              padding: "12px 16px",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <strong>OrientaSaúde • Assistente Clínico</strong>
            <button
              onClick={() => setAberto(false)}
              style={{ background: "none", border: "none", color: "#fff", fontSize: "18px", cursor: "pointer" }}
            >
              ✕
            </button>
          </div>

          {/* Área de Mensagens */}
          <div style={{ flex: 1, padding: "12px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "10px" }}>
            {historico.map((item, idx) => (
              <div
                key={idx}
                style={{
                  alignSelf: item.autor === "usuario" ? "flex-end" : "flex-start",
                  backgroundColor: item.autor === "usuario" ? "#2563eb" : "#f3f4f6",
                  color: item.autor === "usuario" ? "#fff" : "#111827",
                  padding: "10px 12px",
                  borderRadius: "10px",
                  maxWidth: "85%",
                  fontSize: "14px",
                  whiteSpace: "pre-wrap",
                }}
              >
                <div>{renderizarTextoFormatado(item.texto)}</div>

                {/* Rastreabilidade da trajetória do agente */}
                {item.trajetoria && item.trajetoria.length > 0 && (
                  <details style={{ marginTop: "8px", fontSize: "12px", color: "#4b5563" }}>
                    <summary style={{ cursor: "pointer" }}>Ver passos do agente ({item.trajetoria.length})</summary>
                    <ul style={{ paddingLeft: "16px", marginTop: "4px" }}>
                      {item.trajetoria.map((passo, i) => (
                        <li key={i}>
                          <strong>{passo.ferramenta}</strong>: {JSON.stringify(passo.argumentos)}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            ))}

            {/* Card de Confirmação Humana (Human-in-the-Loop) */}
            {pausaConfirmacao && (
              <div
                style={{
                  border: "1px solid #f59e0b",
                  backgroundColor: "#fffbeb",
                  padding: "12px",
                  borderRadius: "10px",
                  fontSize: "13px",
                  color: "#1f2937",
                }}
              >
                {pausaConfirmacao.map((p, i) => {
                  const resumo = formatarResumoPedido(p);
                  return (
                    <div key={i} style={{ marginBottom: "10px", lineHeight: "1.45" }}>
                      <div style={{ fontWeight: "bold", marginBottom: "4px", color: "#92400e" }}>
                        Confirmar agendamento
                      </div>
                      <div><strong>Especialidade:</strong> {resumo.especialidade}</div>
                      <div><strong>Data/Hora:</strong> {resumo.dataHora}</div>
                      <div><strong>Modalidade:</strong> {resumo.modalidade} ({resumo.duracao})</div>
                      {resumo.motivo && (
                        <div><strong>Motivo:</strong> {resumo.motivo}</div>
                      )}
                      <details style={{ marginTop: "6px", fontSize: "11px", color: "#6b7280" }}>
                        <summary style={{ cursor: "pointer" }}>Detalhes técnicos</summary>
                        <pre style={{ fontSize: "11px", overflowX: "auto", margin: "4px 0 0" }}>
                          {JSON.stringify(p.argumentos, null, 2)}
                        </pre>
                      </details>
                    </div>
                  );
                })}
                <div style={{ display: "flex", gap: "8px" }}>
                  <button
                    onClick={() => responderConfirmacao(true)}
                    disabled={carregando}
                    style={{
                      flex: 1,
                      backgroundColor: "#16a34a",
                      color: "#fff",
                      border: "none",
                      padding: "8px",
                      borderRadius: "6px",
                      cursor: "pointer",
                      fontWeight: "bold",
                    }}
                  >
                    Confirmar
                  </button>
                  <button
                    onClick={() => responderConfirmacao(false)}
                    disabled={carregando}
                    style={{
                      flex: 1,
                      backgroundColor: "#dc2626",
                      color: "#fff",
                      border: "none",
                      padding: "8px",
                      borderRadius: "6px",
                      cursor: "pointer",
                    }}
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            )}

            {carregando && <div style={{ fontSize: "12px", color: "#6b7280" }}>OrientaSaúde está analisando...</div>}
          </div>

          {/* Input */}
          <form onSubmit={enviarMensagem} style={{ display: "flex", borderTop: "1px solid #e5e7eb", padding: "8px" }}>
            <input
              type="text"
              value={mensagem}
              onChange={(e) => setMensagem(e.target.value)}
              placeholder="Descreva seus sintomas ou dúvida..."
              disabled={carregando || Boolean(pausaConfirmacao)}
              style={{ flex: 1, border: "1px solid #d1d5db", borderRadius: "6px", padding: "8px", fontSize: "14px" }}
            />
            <button
              type="submit"
              disabled={carregando || Boolean(pausaConfirmacao)}
              style={{
                marginLeft: "6px",
                backgroundColor: "#2563eb",
                color: "#fff",
                border: "none",
                borderRadius: "6px",
                padding: "0 14px",
                cursor: "pointer",
              }}
            >
              Enviar
            </button>
          </form>
          <p
            style={{
              margin: 0,
              padding: "4px 10px 7px",
              fontSize: "11px",
              lineHeight: 1.35,
              color: "#6b7280",
              textAlign: "center",
            }}
          >
            O OrientaSaúde é um assistente com IA e pode cometer erros. Não substitui avaliação médica.
          </p>
        </div>
      )}
    </div>
  );
}
