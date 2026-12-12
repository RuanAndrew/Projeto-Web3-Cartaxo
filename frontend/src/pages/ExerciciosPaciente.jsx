import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import Card from "../components/Card.jsx";
import Btn from "../components/Btn.jsx";
import { useToast } from "../components/ToastProvider.jsx";
import {
  listarPrescricoes,
  listarRealizacoes,
  registrarRealizacao,
  removerRealizacao,
} from "../services/exercicios.js";

const NIVEIS_CONFORTO = [
  { valor: 0, label: "Sem dor (0)" },
  { valor: 2, label: "Desconforto leve (2)" },
  { valor: 5, label: "Dor moderada (5)" },
  { valor: 8, label: "Dor intensa (8)" },
];

function chaveDataLocal(data) {
  return [
    data.getFullYear(),
    String(data.getMonth() + 1).padStart(2, "0"),
    String(data.getDate()).padStart(2, "0"),
  ].join("-");
}

function obterRegistrosDeHoje(registros = []) {
  const hoje = chaveDataLocal(new Date());
  return registros.filter((registro) => {
    const dt = new Date(registro.realizado_em);
    if (Number.isNaN(dt.getTime())) return false;
    return chaveDataLocal(dt) === hoje;
  });
}

function formatarHoraRegistro(iso) {
  if (!iso) return "";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "";
  return dt.toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function InstrucoesExercicio({ descricao }) {
  const [expandido, setExpandido] = useState(false);
  const [transborda, setTransborda] = useState(false);
  const paragrafoRef = useRef(null);

  useLayoutEffect(() => {
    const el = paragrafoRef.current;
    if (!el) return undefined;

    function medir() {
      if (!paragrafoRef.current || expandido) return;
      const { scrollHeight, clientHeight } = paragrafoRef.current;
      setTransborda(scrollHeight > clientHeight + 1);
    }

    medir();

    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(medir);
      observer.observe(el);
      return () => observer.disconnect();
    }

    window.addEventListener("resize", medir);
    return () => window.removeEventListener("resize", medir);
  }, [descricao, expandido]);

  return (
    <div className="pex-instructions-box">
      <p
        ref={paragrafoRef}
        className={`pex-instructions-text ${
          !expandido ? "pex-instructions-clamped" : ""
        }`}
      >
        {descricao}
      </p>

      {(transborda || expandido) && (
        <button
          type="button"
          className="pex-expand-btn"
          onClick={() => setExpandido((v) => !v)}
        >
          {expandido ? "Mostrar menos ↑" : "Ver instruções completas ↓"}
        </button>
      )}
    </div>
  );
}

export default function ExerciciosPaciente() {
  const { showToast } = useToast();

  const [prescricoes, setPrescricoes] = useState([]);
  const [realizacoes, setRealizacoes] = useState({});
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [tentativa, setTentativa] = useState(0);

  // Filtros da listagem
  const [abaFiltro, setAbaFiltro] = useState("todos"); // "todos" | "pendentes" | "concluidos"
  const [busca, setBusca] = useState("");

  // Proteção contra clique acidental: etapa de confirmação antes de enviar + confirmação para desfazer
  const [confirmandoId, setConfirmandoId] = useState(null);
  const [nivelDorEscolhido, setNivelDorEscolhido] = useState(null);
  const [observacaoTexto, setObservacaoTexto] = useState("");
  const [desfazendoConfirmId, setDesfazendoConfirmId] = useState(null);
  const [processandoId, setProcessandoId] = useState(null);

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
          setErro(
            error.message || "Não foi possível carregar seus exercícios."
          );
        }
      } finally {
        if (!controlador.signal.aborted) setCarregando(false);
      }
    }

    carregar();
    return () => controlador.abort();
  }, [tentativa]);

  function abrirConfirmacaoRegistro(prescricaoId) {
    setDesfazendoConfirmId(null);
    setConfirmandoId(prescricaoId);
    setNivelDorEscolhido(null);
    setObservacaoTexto("");
  }

  function cancelarConfirmacaoRegistro() {
    setConfirmandoId(null);
    setNivelDorEscolhido(null);
    setObservacaoTexto("");
  }

  async function confirmarRealizacao(prescricao) {
    setProcessandoId(prescricao.id);
    try {
      const payload = {};
      if (nivelDorEscolhido !== null) {
        payload.nivel_dor = nivelDorEscolhido;
      }
      if (observacaoTexto.trim()) {
        payload.observacoes = observacaoTexto.trim();
      }
      const registro = await registrarRealizacao(prescricao.id, payload);
      setRealizacoes((atuais) => ({
        ...atuais,
        [prescricao.id]: [registro, ...(atuais[prescricao.id] || [])],
      }));
      cancelarConfirmacaoRegistro();
      showToast(
        `Realização de "${prescricao.exercicio?.nome || "exercício"}" confirmada!`
      );
    } catch (error) {
      showToast(error.message || "Não foi possível registrar a realização.");
    } finally {
      setProcessandoId(null);
    }
  }

  async function confirmarDesfazerHoje(prescricao) {
    const registrosHoje = obterRegistrosDeHoje(realizacoes[prescricao.id] || []);
    if (registrosHoje.length === 0) {
      setDesfazendoConfirmId(null);
      return;
    }

    setProcessandoId(prescricao.id);
    try {
      const idsRemover = new Set(registrosHoje.map((r) => r.id));
      for (const reg of registrosHoje) {
        await removerRealizacao(prescricao.id, reg.id);
      }
      setRealizacoes((atuais) => ({
        ...atuais,
        [prescricao.id]: (atuais[prescricao.id] || []).filter(
          (r) => !idsRemover.has(r.id)
        ),
      }));
      setDesfazendoConfirmId(null);
      showToast("Registro de hoje desfeito com sucesso.");
    } catch (error) {
      showToast(error.message || "Não foi possível desfazer o registro.");
    } finally {
      setProcessandoId(null);
    }
  }

  const resumo = useMemo(() => {
    let concluidos = 0;
    let totalRegistros = 0;
    for (const p of prescricoes) {
      const regs = realizacoes[p.id] || [];
      totalRegistros += regs.length;
      if (obterRegistrosDeHoje(regs).length > 0) {
        concluidos += 1;
      }
    }
    const total = prescricoes.length;
    const pendentes = Math.max(0, total - concluidos);
    const percentual = total > 0 ? Math.round((concluidos / total) * 100) : 0;
    return { total, concluidos, pendentes, percentual, totalRegistros };
  }, [prescricoes, realizacoes]);

  const prescricoesFiltradas = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return prescricoes.filter((p) => {
      const concluido =
        obterRegistrosDeHoje(realizacoes[p.id] || []).length > 0;
      if (abaFiltro === "pendentes" && concluido) return false;
      if (abaFiltro === "concluidos" && !concluido) return false;
      if (!termo) return true;
      const nome = (p.exercicio?.nome || "").toLowerCase();
      const desc = (p.exercicio?.descricao || "").toLowerCase();
      const freq = (p.frequencia || "").toLowerCase();
      return (
        nome.includes(termo) || desc.includes(termo) || freq.includes(termo)
      );
    });
  }, [prescricoes, realizacoes, abaFiltro, busca]);

  return (
    <div className="patient-page-stack pex-page">
      {!carregando && !erro && prescricoes.length > 0 && (
        <section className="pex-summary-banner" aria-label="Progresso diário">
          <div className="pex-summary-main">
            <span
              className={`patient-metric-icon ${
                resumo.concluidos === resumo.total
                  ? "metric-icon-green"
                  : "pex-icon-blue"
              }`}
              aria-hidden="true"
            >
              {resumo.concluidos === resumo.total ? "✓" : "◈"}
            </span>

            <div className="pex-summary-copy">
              <div className="pex-summary-title-row">
                <strong>
                  {resumo.concluidos} de {resumo.total} concluído(s) hoje
                </strong>
                <span className="pex-progress-pct">{resumo.percentual}%</span>
              </div>
              <div
                className="pex-progress-track"
                role="progressbar"
                aria-valuenow={resumo.percentual}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className={`pex-progress-fill ${
                    resumo.concluidos === resumo.total
                      ? "pex-progress-fill-complete"
                      : ""
                  }`}
                  style={{ width: `${resumo.percentual}%` }}
                />
              </div>
              <small>
                {resumo.pendentes === 0
                  ? "Parabéns! Você concluiu todas as práticas previstas para hoje."
                  : `Falta(m) ${resumo.pendentes} exercício(s) para completar sua rotina de hoje.`}
              </small>
            </div>
          </div>

          <div className="pex-summary-controls">
            <div className="pex-filter-tabs" role="tablist" aria-label="Filtrar exercícios">
              <button
                type="button"
                role="tab"
                aria-selected={abaFiltro === "todos"}
                className={abaFiltro === "todos" ? "active" : ""}
                onClick={() => setAbaFiltro("todos")}
              >
                Todos ({resumo.total})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={abaFiltro === "pendentes"}
                className={abaFiltro === "pendentes" ? "active" : ""}
                onClick={() => setAbaFiltro("pendentes")}
              >
                Pendentes ({resumo.pendentes})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={abaFiltro === "concluidos"}
                className={abaFiltro === "concluidos" ? "active" : ""}
                onClick={() => setAbaFiltro("concluidos")}
              >
                Concluídos ({resumo.concluidos})
              </button>
            </div>

            {prescricoes.length > 3 && (
              <label className="search-field pex-search-field">
                <span className="search-symbol" aria-hidden="true">
                  ⌕
                </span>
                <input
                  type="search"
                  aria-label="Buscar exercício prescrito"
                  placeholder="Buscar exercício..."
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                />
              </label>
            )}
          </div>
        </section>
      )}

      <Card
        title="Plano de exercícios"
        description="Leia as instruções com atenção antes de iniciar e confirme a realização ao finalizar cada atividade."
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

        {!carregando &&
          !erro &&
          prescricoes.length > 0 &&
          prescricoesFiltradas.length === 0 && (
            <div className="empty-state">
              <strong>Nenhum exercício neste filtro</strong>
              <p>Altere a aba selecionada ou limpe o campo de busca.</p>
              <Btn
                variant="secondary"
                size="sm"
                onClick={() => {
                  setAbaFiltro("todos");
                  setBusca("");
                }}
              >
                Ver todos os exercícios
              </Btn>
            </div>
          )}

        {!carregando && !erro && prescricoesFiltradas.length > 0 && (
          <div className="pex-cards-grid">
            {prescricoesFiltradas.map((prescricao, index) => {
              const exercicio = prescricao.exercicio || {};
              const registros = realizacoes[prescricao.id] || [];
              const registrosHoje = obterRegistrosDeHoje(registros);
              const concluidoHoje = registrosHoje.length > 0;
              const ultimoHoje = registrosHoje[0] || null;
              const horaHoje = ultimoHoje
                ? formatarHoraRegistro(ultimoHoje.realizado_em)
                : "";

              const descricao = String(exercicio.descricao || "");

              const estaConfirmando = confirmandoId === prescricao.id;
              const estaDesfazendo = desfazendoConfirmId === prescricao.id;
              const processando = processandoId === prescricao.id;

              return (
                <article
                  key={prescricao.id}
                  className={`pex-card ${
                    concluidoHoje ? "pex-card-done" : ""
                  }`}
                >
                  <div className="pex-card-top">
                    <div className="pex-card-heading">
                      <span
                        className={`pex-order-badge ${
                          concluidoHoje ? "pex-order-badge-done" : ""
                        }`}
                        aria-hidden="true"
                      >
                        {concluidoHoje
                          ? "✓"
                          : String(index + 1).padStart(2, "0")}
                      </span>

                      <div className="pex-title-wrap">
                        <h3 className="pex-card-title">{exercicio.nome}</h3>
                        <div className="pex-meta-row">
                          <span className="pex-freq-pill">
                            ⏱ {prescricao.frequencia}
                          </span>
                          {registros.length > 0 && (
                            <span className="pex-history-count">
                              {registros.length} prática(s) acumulada(s)
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <span
                      className={`status-pill ${
                        concluidoHoje ? "status-confirmed" : "pex-pill-pending"
                      }`}
                    >
                      {concluidoHoje ? "Concluído hoje" : "Pendente hoje"}
                    </span>
                  </div>

                  <InstrucoesExercicio descricao={descricao} />

                  {/* PAINEL DE CONFIRMAÇÃO EM 2 PASSOS (EVITA REGISTRO POR CLIQUE ACIDENTAL) */}
                  {estaConfirmando && !concluidoHoje && (
                    <div
                      className="pex-confirm-panel"
                      role="region"
                      aria-label={`Confirmar realização de ${exercicio.nome}`}
                    >
                      <div className="pex-confirm-head">
                        <strong>Confirmar realização de hoje?</strong>
                        <small>
                          Se quiser, registre como se sentiu durante o exercício
                          (opcional):
                        </small>
                      </div>

                      <div
                        className="pex-pain-chips"
                        role="group"
                        aria-label="Nível de dor ou desconforto (opcional)"
                      >
                        {NIVEIS_CONFORTO.map((item) => {
                          const ativo = nivelDorEscolhido === item.valor;
                          return (
                            <button
                              key={item.valor}
                              type="button"
                              aria-pressed={ativo}
                              className={`pex-pain-chip ${
                                ativo ? "pex-pain-chip-active" : ""
                              }`}
                              onClick={() =>
                                setNivelDorEscolhido(ativo ? null : item.valor)
                              }
                            >
                              {item.label}
                            </button>
                          );
                        })}
                      </div>

                      <input
                        type="text"
                        maxLength={300}
                        className="pex-obs-input"
                        placeholder="Observação opcional (ex.: executei sem dificuldade)..."
                        value={observacaoTexto}
                        onChange={(e) => setObservacaoTexto(e.target.value)}
                      />

                      <div className="pex-confirm-actions">
                        <Btn
                          variant="secondary"
                          size="sm"
                          disabled={processando}
                          onClick={cancelarConfirmacaoRegistro}
                        >
                          Cancelar
                        </Btn>
                        <Btn
                          variant="primary"
                          size="sm"
                          disabled={processando}
                          onClick={() => confirmarRealizacao(prescricao)}
                        >
                          {processando
                            ? "Salvando..."
                            : "✓ Confirmar realização"}
                        </Btn>
                      </div>
                    </div>
                  )}

                  {/* CONFIRMAÇÃO PARA DESFAZER MARCAÇÃO ACIDENTAL */}
                  {estaDesfazendo && concluidoHoje && (
                    <div
                      className="pex-undo-panel"
                      role="alertdialog"
                      aria-label={`Desfazer registro de ${exercicio.nome}`}
                    >
                      <span>
                        Marcou por engano? Deseja remover o registro de hoje e
                        voltar para pendente?
                      </span>
                      <div className="pex-confirm-actions">
                        <Btn
                          variant="secondary"
                          size="sm"
                          disabled={processando}
                          onClick={() => setDesfazendoConfirmId(null)}
                        >
                          Manter concluído
                        </Btn>
                        <Btn
                          variant="danger"
                          size="sm"
                          disabled={processando}
                          onClick={() => confirmarDesfazerHoje(prescricao)}
                        >
                          {processando ? "Desfazendo..." : "Sim, desfazer"}
                        </Btn>
                      </div>
                    </div>
                  )}

                  {/* RODAPÉ DE AÇÕES DO CARD */}
                  {!estaConfirmando && !estaDesfazendo && (
                    <div className="pex-card-footer">
                      <div className="pex-footer-left">
                        {exercicio.link_video ? (
                          <a
                            href={exercicio.link_video}
                            target="_blank"
                            rel="noreferrer"
                            className="pex-video-link"
                          >
                            ▶ Ver demonstração ↗
                          </a>
                        ) : (
                          <span className="pex-no-video-hint">
                            Orientação descritiva
                          </span>
                        )}

                        {concluidoHoje && (
                          <small className="pex-done-timestamp">
                            {horaHoje
                              ? `Registrado às ${horaHoje}`
                              : "Registrado hoje"}
                            {ultimoHoje?.nivel_dor !== null &&
                            ultimoHoje?.nivel_dor !== undefined
                              ? ` · Dor ${ultimoHoje.nivel_dor}/10`
                              : ""}
                          </small>
                        )}
                      </div>

                      <div className="pex-footer-right">
                        {concluidoHoje ? (
                          <button
                            type="button"
                            className="pex-undo-trigger"
                            disabled={processando}
                            onClick={() => {
                              setConfirmandoId(null);
                              setDesfazendoConfirmId(prescricao.id);
                            }}
                          >
                            ↺ Desfazer registro
                          </button>
                        ) : (
                          <Btn
                            variant="primary"
                            size="sm"
                            disabled={processando}
                            onClick={() =>
                              abrirConfirmacaoRegistro(prescricao.id)
                            }
                          >
                            Registrar realização
                          </Btn>
                        )}
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
