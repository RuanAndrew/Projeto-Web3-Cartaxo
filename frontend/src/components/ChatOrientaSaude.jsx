import { useState } from "react";

const AGENTE_API_URL = (import.meta.env.VITE_ORIENTA_API_URL || "http://localhost:8010").replace(/\/$/, "");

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

  // Gera um thread_id único por sessão do navegador para manter a memória do agente
  const [threadId] = useState(() => `sessao-${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`}`);

  const obterDadosSessao = () => {
    const token = sessionStorage.getItem("clinica.token") || "";
    const usuarioRaw = sessionStorage.getItem("clinica.usuario");
    let usuario = {};
    try {
      if (usuarioRaw) usuario = JSON.parse(usuarioRaw);
    } catch {
      usuario = {};
    }
    return { token, usuario };
  };

  const enviarMensagem = async (e) => {
    e.preventDefault();
    if (!mensagem.trim() || carregando) return;

    const textoUsuario = mensagem.trim();
    setMensagem("");
    setHistorico((prev) => [...prev, { autor: "usuario", texto: textoUsuario }]);
    setCarregando(true);

    const { token, usuario } = obterDadosSessao();

    try {
      const resp = await fetch(`${AGENTE_API_URL}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          thread_id: threadId,
          mensagem: textoUsuario,
          token_clinica: token,
          paciente_id: usuario.id || null,
          paciente_nome: usuario.nome || null,
          paciente_email: usuario.email || null,
        }),
      });

      const dados = await resp.json();
      processarRespostaAgente(dados);
    } catch {
      setHistorico((prev) => [
        ...prev,
        { autor: "agente", texto: "Erro ao conectar com o servidor do OrientaSaúde (porta 8010)." },
      ]);
    } finally {
      setCarregando(false);
    }
  };

  const responderConfirmacao = async (aprovado) => {
    setCarregando(true);
    const { token } = obterDadosSessao();

    try {
      const resp = await fetch(`${AGENTE_API_URL}/chat/confirmar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          thread_id: threadId,
          aprovado,
          token_clinica: token,
        }),
      });

      const dados = await resp.json();
      setPausaConfirmacao(null);
      processarRespostaAgente(dados);
    } catch {
      setHistorico((prev) => [
        ...prev,
        { autor: "agente", texto: "Erro ao enviar confirmação para o agente." },
      ]);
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
          texto: dados.resposta || dados.detail || "Não consegui formular uma resposta agora. Pode reformular sua dúvida?",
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
                  padding: "10px",
                  borderRadius: "8px",
                  fontSize: "13px",
                }}
              >
                {pausaConfirmacao.map((p, i) => (
                  <div key={i} style={{ marginBottom: "8px" }}>
                    <strong>Ação:</strong> {p.ferramenta}
                    <pre style={{ fontSize: "11px", overflowX: "auto", margin: "4px 0" }}>
                      {JSON.stringify(p.argumentos, null, 2)}
                    </pre>
                  </div>
                ))}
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
        </div>
      )}
    </div>
  );
}

