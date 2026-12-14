import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";

import Btn from "../components/Btn.jsx";
import { useToast } from "../components/ToastProvider.jsx";
import {
  diaSemanaDeData,
  formatDataBR,
  formatDataExtenso,
  hojeIso,
} from "../services/profissionaisApi.js";
import {
  garantirSessaoValida,
  lerPayload,
  obterToken,
  removerToken,
} from "../utils/auth.js";
import { UUID_REGEX } from "../utils/profissionalUuid.js";

const API_URL = (
  import.meta.env.VITE_API_URL || "http://localhost:8000"
).replace(/\/$/, "");

const NOMES_MESES = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

const CABECALHO_SEMANA = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

const FILTROS_STATUS = [
  { id: "todos", label: "Todas" },
  { id: "completed", label: "Realizadas" },
  { id: "cancelled", label: "Canceladas" },
  { id: "noshow", label: "Não compareceu" },
  { id: "confirmed", label: "Programadas" },
];

async function fetchComSessao(url, options = {}) {
  let token = obterToken() || (await garantirSessaoValida());
  const montarHeaders = (t) => ({
    ...(options.headers || {}),
    ...(t ? { Authorization: `Bearer ${t}` } : {}),
  });

  let response = await fetch(url, {
    ...options,
    headers: montarHeaders(token),
  });

  if (response.status === 401) {
    removerToken();
    token = await garantirSessaoValida();
    if (token) {
      response = await fetch(url, {
        ...options,
        headers: montarHeaders(token),
      });
    }
  }

  return response;
}

function obterNomePaciente(paciente) {
  return String(paciente?.nome_completo || paciente?.nome || "").trim();
}

function indexarPaciente(mapa, paciente) {
  if (!paciente) return;
  if (paciente.id) {
    mapa[String(paciente.id).toLowerCase()] = paciente;
  }
  if (paciente.user_account_id) {
    mapa[String(paciente.user_account_id).toLowerCase()] = paciente;
  }
}

function iniciaisDeNome(nome = "") {
  const partes = String(nome || "")
    .trim()
    .split(/\s+/)
    .map((p) => p.replace(/[^A-Za-zÀ-ÿ]/g, ""))
    .filter(Boolean);
  if (partes.length === 0) return "PC";
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return `${partes[0][0]}${partes[partes.length - 1][0]}`.toUpperCase();
}

function extrairDataLocalIso(isoDateTime) {
  if (!isoDateTime) return "";
  const d = new Date(isoDateTime);
  if (Number.isNaN(d.getTime())) return "";
  const ano = d.getFullYear();
  const mes = String(d.getMonth() + 1).padStart(2, "0");
  const dia = String(d.getDate()).padStart(2, "0");
  return `${ano}-${mes}-${dia}`;
}

function extrairHoraLocal(isoDateTime) {
  if (!isoDateTime) return "--:--";
  const d = new Date(isoDateTime);
  if (Number.isNaN(d.getTime())) return "--:--";
  const h = String(d.getHours()).padStart(2, "0");
  const m = String(d.getMinutes()).padStart(2, "0");
  return `${h}:${m}`;
}

function horarioParaMinutos(horaStr = "") {
  const [h, m] = String(horaStr).slice(0, 5).split(":").map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

function construirGradeMes(ano, mesZeroBased) {
  const primeiroDia = new Date(ano, mesZeroBased, 1);
  const ultimoDia = new Date(ano, mesZeroBased + 1, 0);
  const totalDias = ultimoDia.getDate();
  const offsetInicio = (primeiroDia.getDay() + 6) % 7;
  const celulas = [];

  for (let i = 0; i < offsetInicio; i += 1) {
    celulas.push(null);
  }

  for (let dia = 1; dia <= totalDias; dia += 1) {
    const mStr = String(mesZeroBased + 1).padStart(2, "0");
    const dStr = String(dia).padStart(2, "0");
    const dataIso = `${ano}-${mStr}-${dStr}`;
    celulas.push({
      dia,
      dataIso,
      diaSemana: diaSemanaDeData(dataIso),
    });
  }

  return celulas;
}

function classificarStatusConsulta(statusBruto) {
  const st = String(statusBruto || "agendado").toLowerCase();
  if (st === "concluido" || st === "concluída") {
    return { label: "Realizada", key: "completed" };
  }
  if (st === "nao_compareceu") {
    return { label: "Não compareceu", key: "noshow" };
  }
  if (st === "cancelado") {
    return { label: "Cancelada", key: "cancelled" };
  }
  if (st === "remarcado") {
    return { label: "Remarcada", key: "rescheduled" };
  }
  if (st === "em_andamento") {
    return { label: "Em atendimento", key: "confirmed" };
  }
  if (st === "aguardando") {
    return { label: "Em espera", key: "confirmed" };
  }
  return { label: "Programada", key: "confirmed" };
}

export default function HistoricoAgenda() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { showToast } = useToast();

  const hoje = useMemo(() => hojeIso(), []);
  const [anoMes, setAnoMes] = useState(() => {
    const d = new Date(`${hoje}T12:00:00`);
    return { ano: d.getFullYear(), mes: d.getMonth() };
  });
  const [dataSelecionada, setDataSelecionada] = useState(hoje);
  const [selecaoInicialAplicada, setSelecaoInicialAplicada] = useState(false);

  const [appointments, setAppointments] = useState([]);
  const [pacientesMap, setPacientesMap] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filtroStatus, setFiltroStatus] = useState("todos");
  const [buscaPaciente, setBuscaPaciente] = useState("");
  const [busyActionId, setBusyActionId] = useState(null);

  const usuarioAtual = useMemo(() => {
    const token = obterToken();
    return token ? lerPayload(token) : null;
  }, []);

  const carregarPacientesPorIds = useCallback(
    async (ids, mapaExistente = {}) => {
      const faltantes = [
        ...new Set(
          ids
            .map((id) => String(id || "").trim())
            .filter(
              (id) => UUID_REGEX.test(id) && !mapaExistente[id.toLowerCase()]
            )
        ),
      ];
      if (faltantes.length === 0) return;

      const encontrados = await Promise.all(
        faltantes.map(async (pid) => {
          try {
            const resp = await fetchComSessao(
              `${API_URL}/api/v1/pacientes/${pid}`
            );
            if (!resp.ok) return null;
            return await resp.json();
          } catch {
            return null;
          }
        })
      );

      const extras = {};
      for (const pac of encontrados) {
        if (pac) indexarPaciente(extras, pac);
      }
      if (Object.keys(extras).length > 0) {
        setPacientesMap((prev) => ({ ...prev, ...extras }));
      }
    },
    []
  );

  const carregarDados = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [respPac, respAg] = await Promise.all([
        fetchComSessao(`${API_URL}/api/v1/pacientes?limit=100`).catch(
          () => null
        ),
        fetchComSessao(`${API_URL}/agendamentos`),
      ]);

      const mapaInicial = {};
      if (respPac && respPac.ok) {
        const dadosPac = await respPac.json();
        const listaPac = Array.isArray(dadosPac)
          ? dadosPac
          : Array.isArray(dadosPac?.items)
            ? dadosPac.items
            : [];
        for (const p of listaPac) {
          indexarPaciente(mapaInicial, p);
        }
        setPacientesMap((prev) => ({ ...prev, ...mapaInicial }));
      }

      if (!respAg.ok) {
        throw new Error("Não foi possível carregar as consultas.");
      }

      const dadosAg = await respAg.json();
      if (!Array.isArray(dadosAg)) {
        throw new Error("Formato de resposta inválido.");
      }

      const vencidosPendentes = dadosAg.filter((apt) => {
        const dtIso = extrairDataLocalIso(apt.data_hora);
        return (
          dtIso &&
          dtIso < hoje &&
          (apt.status === "agendado" || apt.status === "aguardando")
        );
      });

      let listaNormalizada = dadosAg;
      if (vencidosPendentes.length > 0) {
        await Promise.all(
          vencidosPendentes.map((apt) =>
            fetchComSessao(`${API_URL}/agendamentos/${apt.id}/cancelar`, {
              method: "PATCH",
            }).catch(() => null)
          )
        );
        listaNormalizada = dadosAg.map((apt) => {
          const dtIso = extrairDataLocalIso(apt.data_hora);
          return dtIso &&
            dtIso < hoje &&
            (apt.status === "agendado" || apt.status === "aguardando")
            ? { ...apt, status: "cancelado" }
            : apt;
        });
      }

      setAppointments(listaNormalizada);
      await carregarPacientesPorIds(
        listaNormalizada.map((a) => a.paciente_id),
        mapaInicial
      );
    } catch (err) {
      setError(err.message || "Erro ao carregar consultas.");
    } finally {
      setLoading(false);
    }
  }, [hoje, carregarPacientesPorIds]);

  useEffect(() => {
    carregarDados();
  }, [carregarDados]);

  const consultasDoMedico = useMemo(() => {
    const subLogado =
      usuarioAtual?.perfil === "PROFISSIONAL" &&
      UUID_REGEX.test(String(usuarioAtual?.sub || "").trim())
        ? String(usuarioAtual.sub).trim().toLowerCase()
        : null;

    const filtradasPorMedico = subLogado
      ? appointments.filter(
          (apt) =>
            String(apt?.profissional_id || "").trim().toLowerCase() ===
            subLogado
        )
      : appointments;

    const termo = buscaPaciente.trim().toLowerCase();

    return filtradasPorMedico
      .map((apt) => {
        const dataIso = extrairDataLocalIso(apt.data_hora);
        const inicio = extrairHoraLocal(apt.data_hora);
        const duracao = Number(apt.duracao_minutos) || 30;
        const minFim = horarioParaMinutos(inicio) + duracao;
        const fim = `${String(Math.floor(minFim / 60)).padStart(
          2,
          "0"
        )}:${String(minFim % 60).padStart(2, "0")}`;

        const dataPassada = Boolean(dataIso && dataIso < hoje);
        const statusEfetivo =
          dataPassada &&
          (apt.status === "agendado" || apt.status === "aguardando")
            ? "cancelado"
            : apt.status;
        const statusInfo = classificarStatusConsulta(statusEfetivo);

        const pac =
          pacientesMap[String(apt.paciente_id || "").toLowerCase()] || null;
        const pacienteNome = obterNomePaciente(pac) || "Paciente cadastrado";

        return {
          ...apt,
          dataIso,
          inicio,
          fim,
          duracao,
          dataPassada,
          status: statusEfetivo,
          statusLabel: statusInfo.label,
          statusKey: statusInfo.key,
          pacienteNome,
          pacienteIniciais: iniciaisDeNome(pacienteNome),
          modalidadeLabel:
            apt.modalidade === "teleconsulta" ? "Teleconsulta" : "Presencial",
        };
      })
      .filter((item) => {
        if (!item.dataIso) return false;
        if (filtroStatus !== "todos" && item.statusKey !== filtroStatus) {
          return false;
        }
        if (
          termo &&
          !item.pacienteNome.toLowerCase().includes(termo) &&
          !formatDataBR(item.dataIso).includes(termo)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => a.inicio.localeCompare(b.inicio));
  }, [
    appointments,
    pacientesMap,
    usuarioAtual,
    hoje,
    filtroStatus,
    buscaPaciente,
  ]);

  // Se veio por atalho (?aba=historico ou ?aba=futuro) ou se hoje não tem consultas, posiciona na data mais relevante
  useEffect(() => {
    if (loading || selecaoInicialAplicada || consultasDoMedico.length === 0) {
      return;
    }
    const abaParam = searchParams.get("aba");
    const temHoje = consultasDoMedico.some((c) => c.dataIso === hoje);

    let alvoIso = hoje;
    if (abaParam === "futuro") {
      const futuras = consultasDoMedico
        .filter((c) => c.dataIso >= hoje)
        .sort((a, b) => a.dataIso.localeCompare(b.dataIso));
      if (futuras[0]) alvoIso = futuras[0].dataIso;
    } else if (abaParam === "historico") {
      const passadas = consultasDoMedico
        .filter((c) => c.dataIso < hoje)
        .sort((a, b) => b.dataIso.localeCompare(a.dataIso));
      if (passadas[0]) alvoIso = passadas[0].dataIso;
    } else if (!temHoje) {
      const prefixoMesAtual = `${anoMes.ano}-${String(anoMes.mes + 1).padStart(
        2,
        "0"
      )}`;
      const noMesAtual = consultasDoMedico
        .filter((c) => c.dataIso.startsWith(prefixoMesAtual))
        .sort((a, b) => b.dataIso.localeCompare(a.dataIso));
      if (noMesAtual[0]) {
        alvoIso = noMesAtual[0].dataIso;
      }
    }

    const d = new Date(`${alvoIso}T12:00:00`);
    if (!Number.isNaN(d.getTime())) {
      setAnoMes({ ano: d.getFullYear(), mes: d.getMonth() });
      setDataSelecionada(alvoIso);
    }
    setSelecaoInicialAplicada(true);
  }, [
    loading,
    selecaoInicialAplicada,
    consultasDoMedico,
    searchParams,
    hoje,
    anoMes.ano,
    anoMes.mes,
  ]);

  const celulasMes = useMemo(
    () => construirGradeMes(anoMes.ano, anoMes.mes),
    [anoMes]
  );

  const itensPorDataIso = useMemo(() => {
    const mapa = {};
    for (const item of consultasDoMedico) {
      if (!mapa[item.dataIso]) {
        mapa[item.dataIso] = [];
      }
      mapa[item.dataIso].push(item);
    }
    return mapa;
  }, [consultasDoMedico]);

  const resumoMes = useMemo(() => {
    const prefixo = `${anoMes.ano}-${String(anoMes.mes + 1).padStart(2, "0")}`;
    let total = 0;
    let realizadas = 0;
    let canceladas = 0;
    let faltas = 0;
    let programadas = 0;

    for (const item of consultasDoMedico) {
      if (!item.dataIso.startsWith(prefixo)) continue;
      total += 1;
      if (item.statusKey === "completed") realizadas += 1;
      else if (item.statusKey === "cancelled") canceladas += 1;
      else if (item.statusKey === "noshow") faltas += 1;
      else if (item.statusKey === "confirmed") programadas += 1;
    }

    return { total, realizadas, canceladas, faltas, programadas };
  }, [consultasDoMedico, anoMes]);

  const itensDoDiaSelecionado = useMemo(
    () => itensPorDataIso[dataSelecionada] || [],
    [itensPorDataIso, dataSelecionada]
  );

  const resumoDiaSelecionado = useMemo(() => {
    let realizadas = 0;
    let canceladas = 0;
    let faltas = 0;
    let programadas = 0;
    let remarcadas = 0;

    for (const item of itensDoDiaSelecionado) {
      if (item.statusKey === "completed") realizadas += 1;
      else if (item.statusKey === "cancelled") canceladas += 1;
      else if (item.statusKey === "noshow") faltas += 1;
      else if (item.statusKey === "rescheduled") remarcadas += 1;
      else programadas += 1;
    }
    return { realizadas, canceladas, faltas, programadas, remarcadas };
  }, [itensDoDiaSelecionado]);

  const ehDataPassada = Boolean(dataSelecionada && dataSelecionada < hoje);
  const ehHoje = dataSelecionada === hoje;

  function mudarMes(delta) {
    setAnoMes((atual) => {
      const nova = new Date(atual.ano, atual.mes + delta, 1);
      return { ano: nova.getFullYear(), mes: nova.getMonth() };
    });
  }

  function irParaHoje() {
    const d = new Date(`${hoje}T12:00:00`);
    setAnoMes({ ano: d.getFullYear(), mes: d.getMonth() });
    setDataSelecionada(hoje);
  }

  async function handleCancelarConsulta(item) {
    if (busyActionId === item.id) return;
    setBusyActionId(item.id);
    try {
      const resp = await fetchComSessao(
        `${API_URL}/agendamentos/${item.id}/cancelar`,
        { method: "PATCH" }
      );
      if (!resp.ok) {
        const errData = await resp.json().catch(() => ({}));
        throw new Error(
          errData.detail || "Não foi possível cancelar a consulta."
        );
      }
      const atualizado = await resp.json();
      setAppointments((curr) =>
        curr.map((a) => (a.id === item.id ? atualizado : a))
      );
      showToast("Consulta cancelada.");
    } catch (err) {
      showToast(err.message || "Erro ao cancelar consulta.");
    } finally {
      setBusyActionId(null);
    }
  }

  async function handleRetomarConsulta(item) {
    if (busyActionId === item.id || item.dataPassada) return;
    setBusyActionId(item.id);
    try {
      const resp = await fetchComSessao(
        `${API_URL}/agendamentos/${item.id}/reativar`,
        { method: "PATCH" }
      );
      if (!resp.ok) {
        const errData = await resp.json().catch(() => ({}));
        throw new Error(
          errData.detail || "Não foi possível retomar a consulta."
        );
      }
      const atualizado = await resp.json();
      setAppointments((curr) =>
        curr.map((a) => (a.id === item.id ? atualizado : a))
      );
      showToast("Consulta retomada.");
    } catch (err) {
      showToast(err.message || "Erro ao retomar consulta.");
    } finally {
      setBusyActionId(null);
    }
  }

  return (
    <div className="page-stack doctor-calendar-page">
      <section className="card doctor-calendar-card">
        <header className="doctor-calendar-header">
          <div className="doctor-calendar-filters-bar">
            <div className="records-directory-title-group">
              <div
                className="records-specialty-pills"
                role="group"
                aria-label="Filtrar consultas por status"
              >
                {FILTROS_STATUS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    className={`records-filter-pill ${
                      filtroStatus === f.id ? "records-filter-pill-active" : ""
                    }`}
                    onClick={() => setFiltroStatus(f.id)}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <span className="records-count-badge">
                {resumoMes.total} no mês
              </span>
            </div>

            <div className="history-filters-right">
              <label className="search-field doctor-calendar-search">
                <span className="search-symbol" aria-hidden="true">
                  ⌕
                </span>
                <input
                  type="search"
                  aria-label="Buscar paciente no calendário"
                  placeholder="Buscar paciente..."
                  value={buscaPaciente}
                  onChange={(e) => setBuscaPaciente(e.target.value)}
                />
              </label>

              <Btn
                variant="secondary"
                size="sm"
                onClick={() => navigate("/agenda")}
              >
                ← Agenda
              </Btn>
            </div>
          </div>
        </header>

        {error ? (
          <div className="empty-state">
            <strong>Não foi possível carregar o calendário</strong>
            <p>{error}</p>
            <Btn variant="secondary" onClick={carregarDados}>
              Tentar novamente
            </Btn>
          </div>
        ) : (
          <div className="calendar-full-workspace doctor-calendar-workspace">
            {/* COLUNA ESQUERDA: CALENDÁRIO MENSAL */}
            <div className="calendar-month-card">
              <div className="calendar-month-topbar">
                <div className="calendar-month-title">
                  <strong>
                    {NOMES_MESES[anoMes.mes]} de {anoMes.ano}
                  </strong>
                  <div className="doctor-calendar-month-kpis">
                    {resumoMes.realizadas > 0 && (
                      <span className="calendar-summary-chip calendar-summary-chip-completed">
                        ✓ {resumoMes.realizadas} realizada(s)
                      </span>
                    )}
                    {resumoMes.canceladas > 0 && (
                      <span className="calendar-summary-chip calendar-summary-chip-cancelled">
                        ✕ {resumoMes.canceladas} cancelada(s)
                      </span>
                    )}
                    {resumoMes.faltas > 0 && (
                      <span className="calendar-summary-chip calendar-summary-chip-noshow">
                        ⊘ {resumoMes.faltas} não compareceu
                      </span>
                    )}
                    {resumoMes.programadas > 0 && (
                      <span className="calendar-summary-chip calendar-summary-chip-confirmed">
                        ◷ {resumoMes.programadas} programada(s)
                      </span>
                    )}
                    {resumoMes.total === 0 && !loading && (
                      <small>Nenhuma consulta neste mês</small>
                    )}
                  </div>
                </div>

                <div className="schedule-week-Step-controls">
                  <button
                    type="button"
                    className="schedule-week-nav-btn"
                    onClick={() => mudarMes(-1)}
                  >
                    ◀ Mês anterior
                  </button>
                  <button
                    type="button"
                    className="schedule-week-nav-btn"
                    onClick={irParaHoje}
                  >
                    Hoje
                  </button>
                  <button
                    type="button"
                    className="schedule-week-nav-btn"
                    onClick={() => mudarMes(1)}
                  >
                    Próximo mês ▶
                  </button>
                </div>
              </div>

              <div className="calendar-month-weekdays">
                {CABECALHO_SEMANA.map((d) => (
                  <span key={d}>{d}</span>
                ))}
              </div>

              <div className="calendar-month-grid">
                {celulasMes.map((celula, idx) => {
                  if (!celula) {
                    return (
                      <div
                        key={`vazio-${idx}`}
                        className="calendar-day-cell calendar-day-cell-empty"
                      />
                    );
                  }

                  const itensDia = itensPorDataIso[celula.dataIso] || [];
                  const selecionado = celula.dataIso === dataSelecionada;
                  const celulaHoje = celula.dataIso === hoje;

                  return (
                    <button
                      type="button"
                      key={celula.dataIso}
                      onClick={() => setDataSelecionada(celula.dataIso)}
                      className={`calendar-day-cell ${
                        selecionado ? "calendar-day-cell-selected" : ""
                      } ${celulaHoje ? "calendar-day-cell-today" : ""} ${
                        itensDia.length > 0 ? "calendar-day-cell-has-slots" : ""
                      }`}
                    >
                      <div className="calendar-day-cell-top">
                        <span className="calendar-day-number">
                          {celula.dia}
                        </span>
                        {itensDia.length > 0 && (
                          <span className="calendar-day-count-badge">
                            {itensDia.length} ag.
                          </span>
                        )}
                      </div>

                      <div className="calendar-day-previews">
                        {itensDia.slice(0, 3).map((s) => (
                          <span
                            key={s.id}
                            className={`calendar-day-mini-pill calendar-day-mini-pill-${s.statusKey}`}
                          >
                            {s.inicio} · {s.pacienteNome.split(" ")[0]}
                          </span>
                        ))}
                        {itensDia.length > 3 && (
                          <span className="calendar-day-more-pill">
                            +{itensDia.length - 3}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* COLUNA DIREITA: LISTA DE CONSULTAS DO DIA SELECIONADO */}
            <aside className="calendar-day-detail-card">
              <div className="calendar-day-detail-header">
                <span className="eyebrow">
                  {ehHoje
                    ? "CONSULTAS DE HOJE"
                    : ehDataPassada
                      ? "HISTÓRICO DA DATA"
                      : "AGENDA FUTURA"}
                </span>
                <h3>{formatDataExtenso(dataSelecionada)}</h3>
                <p>
                  {loading
                    ? "Carregando consultas..."
                    : itensDoDiaSelecionado.length === 0
                      ? `Nenhuma consulta em ${formatDataBR(dataSelecionada)}.`
                      : `${itensDoDiaSelecionado.length} consulta(s) em ${formatDataBR(
                          dataSelecionada
                        )}.`}
                </p>

                {itensDoDiaSelecionado.length > 0 && (
                  <div className="calendar-history-summary-pills">
                    {resumoDiaSelecionado.realizadas > 0 && (
                      <span className="calendar-summary-chip calendar-summary-chip-completed">
                        ✓ {resumoDiaSelecionado.realizadas} realizada(s)
                      </span>
                    )}
                    {resumoDiaSelecionado.canceladas > 0 && (
                      <span className="calendar-summary-chip calendar-summary-chip-cancelled">
                        ✕ {resumoDiaSelecionado.canceladas} cancelada(s)
                      </span>
                    )}
                    {resumoDiaSelecionado.faltas > 0 && (
                      <span className="calendar-summary-chip calendar-summary-chip-noshow">
                        ⊘ {resumoDiaSelecionado.faltas} não compareceu
                      </span>
                    )}
                    {resumoDiaSelecionado.programadas > 0 && (
                      <span className="calendar-summary-chip calendar-summary-chip-confirmed">
                        ◷ {resumoDiaSelecionado.programadas} programada(s)
                      </span>
                    )}
                    {resumoDiaSelecionado.remarcadas > 0 && (
                      <span className="calendar-summary-chip calendar-summary-chip-rescheduled">
                        ↻ {resumoDiaSelecionado.remarcadas} remarcada(s)
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div className="calendar-day-detail-section">
                <strong className="calendar-day-section-title">
                  Consultas em {formatDataBR(dataSelecionada)}
                </strong>

                {loading ? (
                  <div className="calendar-day-empty-notice">
                    Carregando registros...
                  </div>
                ) : itensDoDiaSelecionado.length === 0 ? (
                  <div className="calendar-day-empty-notice">
                    Nenhuma consulta registrada para este dia.
                  </div>
                ) : (
                  <div className="calendar-history-list">
                    {itensDoDiaSelecionado.map((item) => {
                      const podeCancelar =
                        !item.dataPassada && item.statusKey === "confirmed";
                      const podeRetomar =
                        !item.dataPassada && item.statusKey === "cancelled";

                      return (
                        <article
                          key={item.id}
                          className={`calendar-history-item calendar-history-item-${item.statusKey} doctor-cal-appt-item`}
                        >
                          <div className="calendar-history-item-main">
                            <div className="calendar-history-time-row">
                              <strong>
                                {item.inicio} – {item.fim}
                              </strong>
                              <span
                                className={`status-pill status-${item.statusKey}`}
                              >
                                {item.statusLabel}
                              </span>
                            </div>

                            <div className="doctor-cal-patient-line">
                              <span
                                className="doctor-cal-mini-avatar"
                                aria-hidden="true"
                              >
                                {item.pacienteIniciais}
                              </span>
                              <span className="calendar-history-patient-name">
                                {item.pacienteNome}
                              </span>
                              <small className="calendar-history-modality">
                                · {item.modalidadeLabel} ({item.duracao} min)
                              </small>
                            </div>
                          </div>

                          <div className="doctor-cal-item-actions">
                            {!item.dataPassada &&
                              item.modalidade === "teleconsulta" &&
                              item.link_teleconsulta &&
                              item.statusKey === "confirmed" && (
                                <a
                                  href={item.link_teleconsulta}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="doctor-cal-mini-btn doctor-cal-mini-btn-primary"
                                >
                                  📹 Sala
                                </a>
                              )}

                            <button
                              type="button"
                              className="doctor-cal-mini-btn"
                              onClick={() =>
                                navigate(`/prontuario/${item.paciente_id}`)
                              }
                            >
                              Prontuário
                            </button>

                            {podeCancelar && (
                              <button
                                type="button"
                                className="doctor-cal-mini-btn doctor-cal-mini-btn-danger"
                                disabled={busyActionId === item.id}
                                onClick={() => handleCancelarConsulta(item)}
                              >
                                Cancelar
                              </button>
                            )}

                            {podeRetomar && (
                              <button
                                type="button"
                                className="doctor-cal-mini-btn"
                                disabled={busyActionId === item.id}
                                onClick={() => handleRetomarConsulta(item)}
                              >
                                Retomar
                              </button>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            </aside>
          </div>
        )}
      </section>
    </div>
  );
}
