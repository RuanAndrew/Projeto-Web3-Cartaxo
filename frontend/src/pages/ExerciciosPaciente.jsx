import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

import Card from "../components/Card.jsx";
import Btn from "../components/Btn.jsx";
import { useToast } from "../components/ToastProvider.jsx";
import {
  listarPrescricoes,
  listarRealizacoes,
  registrarRealizacao,
} from "../services/exercicios.js";

function realizadoHoje(registros) {
  function chaveData(data) {
    return [
      data.getFullYear(),
      String(data.getMonth() + 1).padStart(2, "0"),
      String(data.getDate()).padStart(2, "0"),
    ].join("-");
  }

  const hoje = chaveData(new Date());
  return registros.some(
    (registro) =>
      chaveData(new Date(registro.realizado_em)) === hoje
  );
}

export default function ExerciciosPaciente() {
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [prescricoes, setPrescricoes] = useState([]);
  const [realizacoes, setRealizacoes] = useState({});
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [tentativa, setTentativa] = useState(0);
  const [registrandoId, setRegistrandoId] = useState(null);

  useEffect(() => {
    const controlador = new AbortController();
    setCarregando(true);
    setErro("");

    async function carregar() {
      try {
        const lista = await listarPrescricoes(undefined, {
          signal: controlador.signal,
        });
        const resultados = await Promise.all(
          lista.map(async (prescricao) => [
            prescricao.id,
            await listarRealizacoes(prescricao.id, {
              signal: controlador.signal,
            }),
          ])
        );
        if (controlador.signal.aborted) return;
        setPrescricoes(lista);
        setRealizacoes(Object.fromEntries(resultados));
      } catch (error) {
        if (error.name !== "AbortError" && !controlador.signal.aborted) {
          setErro(error.message || "Não foi possível carregar seus exercícios.");
        }
      } finally {
        if (!controlador.signal.aborted) setCarregando(false);
      }
    }

    carregar();
    return () => controlador.abort();
  }, [tentativa]);

  async function marcarComoFeito(prescricao) {
    setRegistrandoId(prescricao.id);
    try {
      const registro = await registrarRealizacao(prescricao.id);
      setRealizacoes((atuais) => ({
        ...atuais,
        [prescricao.id]: [...(atuais[prescricao.id] || []), registro],
      }));
      showToast("Realização registrada com sucesso.");
    } catch (error) {
      showToast(error.message || "Não foi possível registrar a realização.");
    } finally {
      setRegistrandoId(null);
    }
  }

  return (
    <div className="patient-page-stack">
      <section className="page-heading">
        <div>
          <span className="eyebrow">SEU ESPAÇO DE CUIDADO</span>
          <h2 className="page-title">Meus exercícios</h2>
          <p className="page-subtitle">
            Atividades e orientações descritas pelo seu profissional de saúde.
          </p>
        </div>

        <Btn variant="secondary" onClick={() => navigate("/portal")}>
          ← Voltar
        </Btn>
      </section>

      <Card
        title="Plano de exercícios"
        description="Siga atentamente as instruções de frequência e execução."
      >
        {carregando && (
          <p className="receitas-feedback" role="status">
            Carregando seus exercícios...
          </p>
        )}

        {!carregando && erro && (
          <div className="receitas-feedback" role="alert">
            <p>{erro}</p>
            <Btn variant="secondary" onClick={() => setTentativa((n) => n + 1)}>
              Tentar novamente
            </Btn>
          </div>
        )}

        {!carregando && !erro && prescricoes.length === 0 && (
          <div className="empty-state">
            <span className="empty-state-icon" aria-hidden="true">
              ▤
            </span>
            <strong>Nenhum exercício prescrito</strong>
            <p>
              Quando seu profissional prescrever exercícios, eles aparecerão
              aqui.
            </p>
          </div>
        )}

        {!carregando && !erro && prescricoes.length > 0 && (
          <div className="patient-records-grid">
            {prescricoes.map((prescricao) => {
              const exercicio = prescricao.exercicio;
              const registros = realizacoes[prescricao.id] || [];
              const concluidoHoje = realizadoHoje(registros);

              return (
                <article
                  className="patient-record-card"
                  key={prescricao.id}
                  style={{
                    opacity: concluidoHoje ? 0.78 : 1,
                    transition: "opacity 0.2s ease",
                  }}
                >
                  <div className="patient-record-card-main">
                    <div className="patient-record-info">
                      <div className="patient-record-name-line">
                        <strong>{exercicio.nome}</strong>
                        {concluidoHoje && (
                          <span className="status-pill status-confirmed">
                            Concluído hoje
                          </span>
                        )}
                      </div>

                      <p
                        style={{
                          margin: "0.45rem 0",
                          fontSize: "0.92rem",
                          color: "var(--text-secondary, #4b5563)",
                        }}
                      >
                        {exercicio.descricao}
                      </p>
                      <small className="patient-record-meta">
                        <strong>Frequência:</strong> {prescricao.frequencia}
                      </small>
                    </div>
                  </div>

                  <div
                    className="patient-record-card-action"
                    style={{
                      display: "flex",
                      gap: "0.5rem",
                      marginTop: "0.75rem",
                      flexWrap: "wrap",
                    }}
                  >
                    {exercicio.link_video && (
                      <a
                        href={exercicio.link_video}
                        target="_blank"
                        rel="noreferrer"
                        className="btn btn-sm btn-outline"
                      >
                        Ver demonstração ↗
                      </a>
                    )}

                    <Btn
                      variant={concluidoHoje ? "secondary" : "primary"}
                      size="sm"
                      disabled={concluidoHoje || registrandoId === prescricao.id}
                      onClick={() => marcarComoFeito(prescricao)}
                    >
                      {registrandoId === prescricao.id
                        ? "Registrando..."
                        : concluidoHoje
                          ? "✓ Concluído hoje"
                          : "Registrar realização"}
                    </Btn>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
