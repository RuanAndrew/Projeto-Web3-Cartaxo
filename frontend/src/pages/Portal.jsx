import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";

import { useToast } from "../components/ToastProvider.jsx";
import Card from "../components/Card.jsx";
import Btn from "../components/Btn.jsx";
import {
  DIAS_SEMANA,
  diaSemanaDeData,
  hojeIso,
  listarDisponibilidades,
  listarEspecialidades,
  listarProfissionais,
} from "../services/profissionaisApi.js";
import { listarReceitas } from "../services/documentos.js";
import { resolverUuidProfissional } from "../utils/profissionalUuid.js";
import {
  garantirSessaoValida,
  lerPayload,
  obterPacienteId,
  obterToken,
  removerToken,
} from "../utils/auth.js";

const API_URL = (
  import.meta.env.VITE_API_URL || "http://localhost:8000"
).replace(/\/$/, "");

const MESES_CURTOS = [
  "JAN", "FEV", "MAR", "ABR", "MAI", "JUN",
  "JUL", "AGO", "SET", "OUT", "NOV", "DEZ",
];

const NOMES_MESES = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];

const CABECALHO_SEMANA = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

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

function extrairDataLocalIso(isoDateTime) {
  if (!isoDateTime) return "";
  const d = new Date(isoDateTime);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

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

const STATUS_CONFIG = {
  agendado: { label: "Agendada", bg: "#e0f2fe", color: "#0369a1" },
  aguardando: { label: "Aguardando", bg: "#fef3c7", color: "#b45309" },
  em_andamento: { label: "Em atendimento", bg: "#ede9fe", color: "#6d28d9" },
  concluido: { label: "Concluída", bg: "#dcfce7", color: "#15803d" },
  cancelado: { label: "Cancelada", bg: "#fee2e2", color: "#b91c1c" },
  nao_compareceu: { label: "Não compareceu", bg: "#f3f4f6", color: "#4b5563" },
  remarcado: { label: "Remarcada", bg: "#fef3c7", color: "#b45309" },
};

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

function formatarHoraIso(iso) {
  if (!iso) return "--:--";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "--:--";
  return d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

function formatarDataCompleta(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function labelDiaSemana(valor) {
  return DIAS_SEMANA.find((d) => d.value === valor)?.label || valor;
}

function minutosParaHora(totalMinutos) {
  const h = String(Math.floor(totalMinutos / 60)).padStart(2, "0");
  const m = String(totalMinutos % 60).padStart(2, "0");
  return `${h}:${m}`;
}

function horaParaMinutos(horaStr = "") {
  const [h, m] = String(horaStr).slice(0, 5).split(":").map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

function calcularJanelasDeDisponibilidade(disponibilidades, dataIso) {
  const diaSem = diaSemanaDeData(dataIso);
  const validas = (Array.isArray(disponibilidades) ? disponibilidades : [])
    .map((f) => ({
      ...f,
      inicioMin: horaParaMinutos(f.horario_inicio || f.hora_inicio),
      fimMin: horaParaMinutos(f.horario_fim || f.hora_fim),
    }))
    .filter((f) => f.fimMin - f.inicioMin >= 20);

  const faixasDoDia = validas.filter((d) =>
    d.data_atendimento ? d.data_atendimento === dataIso : d.dia_semana === diaSem
  );

  if (faixasDoDia.length > 0) {
    return faixasDoDia.map((f) => ({ inicio: f.inicioMin, fim: f.fimMin }));
  }

  const temGradeSemanal = validas.some((d) => !d.data_atendimento);
  if (!temGradeSemanal) {
    return [
      { inicio: 8 * 60, fim: 12 * 60 },
      { inicio: 13 * 60, fim: 17 * 60 },
    ];
  }

  return [];
}

function SeletorAgendaProfissional({
  profissionalId,
  profissionalRegistroId = null,
  profissionalUuid = null,
  dataSelecionada,
  horarioSelecionado,
  onSelecionarData,
  onSelecionarHorario,
  ignorarHorarioIso = null,
}) {
  const [disponibilidades, setDisponibilidades] = useState([]);
  const [ocupados, setOcupados] = useState([]);
  const [carregando, setCarregando] = useState(false);
  const [anoMes, setAnoMes] = useState(() => {
    const base = dataSelecionada || hojeIso();
    const d = new Date(`${base}T12:00:00`);
    return { ano: d.getFullYear(), mes: d.getMonth() };
  });

  useEffect(() => {
    if (!profissionalId && !profissionalUuid) {
      setDisponibilidades([]);
      setOcupados([]);
      return;
    }

    const idDisp =
      profissionalRegistroId ||
      (/^\d+$/.test(String(profissionalId || "").trim())
        ? profissionalId
        : null);
    const profUuid =
      profissionalUuid ||
      normalizarUuid(profissionalId, "22222222-2222-4222-8222-");
    let ativo = true;
    setCarregando(true);

    Promise.all([
      idDisp ? listarDisponibilidades(idDisp).catch(() => []) : Promise.resolve([]),
      fetchComSessao(`${API_URL}/agendamentos/profissionais/${profUuid}/ocupados`)
        .then(async (r) => (r.ok ? r.json() : []))
        .catch(() => []),
    ])
      .then(([disps, ocList]) => {
        if (!ativo) return;
        setDisponibilidades(Array.isArray(disps) ? disps : []);
        setOcupados(Array.isArray(ocList) ? ocList : []);
      })
      .finally(() => {
        if (ativo) setCarregando(false);
      });

    return () => {
      ativo = false;
    };
  }, [profissionalId, profissionalRegistroId, profissionalUuid]);

  const calcularSlots = useMemo(() => {
    const hoje = hojeIso();
    const ignoreTs = ignorarHorarioIso ? new Date(ignorarHorarioIso).getTime() : null;

    return (dataIso) => {
      if ((!profissionalId && !profissionalUuid) || !dataIso || dataIso < hoje) {
        return [];
      }

      const janelas = calcularJanelasDeDisponibilidade(disponibilidades, dataIso);

      const intervalosOcupados = ocupados
        .filter((oc) => {
          if (ignoreTs && Math.abs(new Date(oc.data_hora).getTime() - ignoreTs) < 60000) {
            return false;
          }
          return extrairDataLocalIso(oc.data_hora) === dataIso;
        })
        .map((oc) => {
          const d = new Date(oc.data_hora);
          const ini = d.getHours() * 60 + d.getMinutes();
          return { inicio: ini, fim: ini + (Number(oc.duracao_minutos) || 20) };
        });

      const agora = new Date();
      const ehHoje = dataIso === hoje;
      const minAgora = agora.getHours() * 60 + agora.getMinutes();

      const slotsMap = new Map();
      for (const janela of janelas) {
        for (let m = janela.inicio; m + 20 <= janela.fim; m += 20) {
          const hora = minutosParaHora(m);
          if (slotsMap.has(hora)) continue;
          const passadoHoje = ehHoje && m <= minAgora;
          const ocupado = intervalosOcupados.some(
            (oc) => m < oc.fim && m + 20 > oc.inicio
          );
          slotsMap.set(hora, {
            hora,
            disponivel: !passadoHoje && !ocupado,
            motivo: passadoHoje ? "Encerrado" : ocupado ? "Ocupado" : "Livre",
          });
        }
      }

      return Array.from(slotsMap.values()).sort((a, b) =>
        a.hora.localeCompare(b.hora)
      );
    };
  }, [profissionalId, disponibilidades, ocupados, ignorarHorarioIso]);

  const celulasMes = useMemo(
    () => construirGradeMes(anoMes.ano, anoMes.mes),
    [anoMes]
  );

  const resumoDias = useMemo(() => {
    const mapa = {};
    if (!profissionalId && !profissionalUuid) return mapa;
    for (const cel of celulasMes) {
      if (!cel) continue;
      const slots = calcularSlots(cel.dataIso);
      const livres = slots.filter((s) => s.disponivel).length;
      const encerrados = slots.filter((s) => s.motivo === "Encerrado").length;
      const encerradoHoje =
        slots.length > 0 && livres === 0 && encerrados === slots.length;
      mapa[cel.dataIso] = {
        livres,
        atende: slots.length > 0 && !encerradoHoje,
        encerradoHoje,
      };
    }
    return mapa;
  }, [celulasMes, profissionalId, profissionalUuid, calcularSlots]);

  const gradeDia = useMemo(
    () => calcularSlots(dataSelecionada),
    [calcularSlots, dataSelecionada]
  );

  return (
    <div
      style={{
        marginTop: "12px",
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
        gap: "14px",
        alignItems: "start",
      }}
    >
      <div
        style={{
          padding: "12px",
          borderRadius: "12px",
          background: "#ffffff",
          border: "1px solid #e2e8f0",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: "8px",
          }}
        >
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() =>
              setAnoMes((prev) => {
                const d = new Date(prev.ano, prev.mes - 1, 1);
                return { ano: d.getFullYear(), mes: d.getMonth() };
              })
            }
          >
            ‹
          </button>
          <strong style={{ fontSize: "0.92rem", color: "#0f172a" }}>
            {NOMES_MESES[anoMes.mes]} {anoMes.ano}
          </strong>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() =>
              setAnoMes((prev) => {
                const d = new Date(prev.ano, prev.mes + 1, 1);
                return { ano: d.getFullYear(), mes: d.getMonth() };
              })
            }
          >
            ›
          </button>
        </div>

        <div
          style={{
            display: "flex",
            gap: "10px",
            fontSize: "0.72rem",
            color: "#475569",
            marginBottom: "8px",
            flexWrap: "wrap",
          }}
        >
          <span style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
            <span style={{ width: 9, height: 9, borderRadius: 3, background: "#dcfce7", border: "1px solid #16a34a" }} />
            Disponível
          </span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
            <span style={{ width: 9, height: 9, borderRadius: 3, background: "#fee2e2", border: "1px solid #dc2626" }} />
            Lotado
          </span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
            <span style={{ width: 9, height: 9, borderRadius: 3, background: "#f1f5f9", border: "1px solid #cbd5e1" }} />
            Sem atendimento
          </span>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(7, 1fr)",
            gap: "4px",
            textAlign: "center",
            fontSize: "0.72rem",
            fontWeight: 600,
            color: "#64748b",
            marginBottom: "4px",
          }}
        >
          {CABECALHO_SEMANA.map((dia) => (
            <div key={dia}>{dia}</div>
          ))}
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(7, 1fr)",
            gap: "4px",
          }}
        >
          {celulasMes.map((cel, idx) => {
            if (!cel) return <div key={`empty-${idx}`} />;
            const hoje = hojeIso();
            const passado = cel.dataIso < hoje;
            const info = resumoDias[cel.dataIso] || { livres: 0, atende: false };
            const temVaga = !passado && info.livres > 0;
            const lotado = !passado && info.atende && info.livres === 0;
            const selecionada = dataSelecionada === cel.dataIso;

            let bg = "#f8fafc";
            let border = "1px solid #e2e8f0";
            let color = "#94a3b8";

            if (temVaga) {
              bg = selecionada ? "#0284c7" : "#f0fdf4";
              border = selecionada ? "2px solid #0369a1" : "1px solid #86efac";
              color = selecionada ? "#ffffff" : "#166534";
            } else if (lotado) {
              bg = selecionada ? "#b91c1c" : "#fef2f2";
              border = "1px solid #fecaca";
              color = selecionada ? "#ffffff" : "#b91c1c";
            }

            return (
              <button
                key={cel.dataIso}
                type="button"
                disabled={passado || !info.atende}
                onClick={() => onSelecionarData(cel.dataIso)}
                style={{
                  padding: "5px 2px",
                  borderRadius: "7px",
                  background: bg,
                  border,
                  color,
                  cursor: temVaga || lotado ? "pointer" : "not-allowed",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  minHeight: "42px",
                  justifyContent: "center",
                }}
              >
                <strong style={{ fontSize: "0.82rem" }}>{cel.dia}</strong>
                <small style={{ fontSize: "0.62rem", lineHeight: 1.1 }}>
                  {passado
                    ? ""
                    : temVaga
                      ? `${info.livres} livre${info.livres > 1 ? "s" : ""}`
                      : info.encerradoHoje
                        ? "Encerrado"
                        : lotado
                          ? "Lotado"
                          : "—"}
                </small>
              </button>
            );
          })}
        </div>
      </div>

      <div
        style={{
          padding: "12px",
          borderRadius: "12px",
          background: "#f8fafc",
          border: "1px solid #e2e8f0",
          minHeight: "100%",
        }}
      >
        {!dataSelecionada ? (
          <div style={{ padding: "20px 8px", textAlign: "center", color: "#64748b" }}>
            <strong>Selecione uma data no calendário</strong>
            <p style={{ fontSize: "0.82rem", marginTop: "4px" }}>
              Clique em um dia em verde para escolher o horário.
            </p>
          </div>
        ) : (
          <>
            <strong style={{ display: "block", fontSize: "0.88rem", color: "#0f172a", marginBottom: "8px" }}>
              Horários em {formatarDataCompleta(`${dataSelecionada}T12:00:00`)} (
              {labelDiaSemana(diaSemanaDeData(dataSelecionada))})
            </strong>

            {carregando ? (
              <p style={{ fontSize: "0.85rem", color: "#475569" }}>Consultando horários...</p>
            ) : gradeDia.length === 0 ? (
              <p style={{ fontSize: "0.85rem", color: "#b45309" }}>
                Nenhum horário disponível nesta data.
              </p>
            ) : (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(88px, 1fr))",
                  gap: "6px",
                }}
              >
                {gradeDia.map((slot) => {
                  const selecionado = horarioSelecionado === slot.hora;
                  return (
                    <button
                      key={slot.hora}
                      type="button"
                      disabled={!slot.disponivel}
                      onClick={() => onSelecionarHorario(slot.hora)}
                      style={{
                        padding: "7px 4px",
                        borderRadius: "7px",
                        border: selecionado
                          ? "2px solid #0284c7"
                          : slot.disponivel
                            ? "1px solid #86efac"
                            : "1px solid #fecaca",
                        background: !slot.disponivel
                          ? "#fef2f2"
                          : selecionado
                            ? "#e0f2fe"
                            : "#ffffff",
                        color: !slot.disponivel
                          ? "#b91c1c"
                          : selecionado
                            ? "#0369a1"
                            : "#166534",
                        cursor: slot.disponivel ? "pointer" : "not-allowed",
                        textAlign: "center",
                        fontWeight: selecionado ? 700 : 600,
                        textDecoration: !slot.disponivel ? "line-through" : "none",
                      }}
                    >
                      <div style={{ fontSize: "0.85rem" }}>{slot.hora}</div>
                      <small style={{ fontSize: "0.68rem" }}>
                        {selecionado ? "✓ Escolhido" : slot.motivo}
                      </small>
                    </button>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default function Portal() {
  const [agendamentos, setAgendamentos] = useState([]);
  const [carregandoAgenda, setCarregandoAgenda] = useState(true);
  const [abaConsultas, setAbaConsultas] = useState("proximas");
  const [filtroStatusHistorico, setFiltroStatusHistorico] = useState("todos");
  const [buscaConsultas, setBuscaConsultas] = useState("");
  const [paginaConsultas, setPaginaConsultas] = useState(1);
  const [busyId, setBusyId] = useState(null);

  const [prescricoes, setPrescricoes] = useState([]);
  const [carregandoExercicios, setCarregandoExercicios] = useState(true);
  const [registrandoPrescricaoId, setRegistrandoPrescricaoId] = useState(null);
  const [confirmandoExId, setConfirmandoExId] = useState(null);
  const [indiceExercicio, setIndiceExercicio] = useState(0);
  const [praticasHojeIds, setPraticasHojeIds] = useState([]);

  const [receitas, setReceitas] = useState([]);
  const [carregandoReceitas, setCarregandoReceitas] = useState(true);

  const [especialidades, setEspecialidades] = useState([]);
  const [profissionais, setProfissionais] = useState([]);
  const [disponibilidadesProf, setDisponibilidadesProf] = useState([]);
  const [carregandoDisp, setCarregandoDisp] = useState(false);

  const [mostrarAgendar, setMostrarAgendar] = useState(false);
  const [salvandoAgendamento, setSalvandoAgendamento] = useState(false);
  const [novoAgendamento, setNovoAgendamento] = useState({
    especialidade_id: "",
    profissional_id: "",
    modalidade: "presencial",
    data: "",
    horario: "",
  });

  const [remarcandoId, setRemarcandoId] = useState(null);
  const [remarcarForm, setRemarcarForm] = useState({ data: "", horario: "" });

  const [horariosOcupadosProf, setHorariosOcupadosProf] = useState([]);
  const [carregandoOcupados, setCarregandoOcupados] = useState(false);
  const [anoMesCalendario, setAnoMesCalendario] = useState(() => {
    const d = new Date(`${hojeIso()}T12:00:00`);
    return { ano: d.getFullYear(), mes: d.getMonth() };
  });

  const resolverUuidDoProfissional = useMemo(() => {
    return (profIdOuUuid) => {
      const chave = String(profIdOuUuid || "").trim();
      if (!chave) return "";
      if (UUID_REGEX.test(chave)) return chave;
      const idx = profissionais.findIndex((p) => String(p.id) === chave);
      if (idx >= 0) {
        return resolverUuidProfissional(profissionais[idx], idx);
      }
      return normalizarUuid(chave, "22222222-2222-4222-8222-");
    };
  }, [profissionais]);

  useEffect(() => {
    const profId = novoAgendamento.profissional_id;
    if (!profId) {
      setHorariosOcupadosProf([]);
      return;
    }

    const profUuid = resolverUuidDoProfissional(profId);
    if (!profUuid) {
      setHorariosOcupadosProf([]);
      return;
    }
    let ativo = true;
    setCarregandoOcupados(true);
    fetchComSessao(
      `${API_URL}/agendamentos/profissionais/${profUuid}/ocupados`
    )
      .then(async (resp) => {
        if (!ativo) return;
        if (resp.ok) {
          const dados = await resp.json();
          setHorariosOcupadosProf(Array.isArray(dados) ? dados : []);
        } else {
          setHorariosOcupadosProf([]);
        }
      })
      .catch(() => {
        if (ativo) setHorariosOcupadosProf([]);
      })
      .finally(() => {
        if (ativo) setCarregandoOcupados(false);
      });

    return () => {
      ativo = false;
    };
  }, [novoAgendamento.profissional_id, resolverUuidDoProfissional]);

  const { showToast } = useToast();
  const navigate = useNavigate();

  const [nomePacienteApi, setNomePacienteApi] = useState("");

  useEffect(() => {
    let ativo = true;

    async function carregarNomePaciente() {
      try {
        const respMe = await fetchComSessao(`${API_URL}/api/v1/pacientes/me`);
        if (!ativo || !respMe.ok) return;
        const dados = await respMe.json();
        const nomeCompleto = String(
          dados?.nome_completo || dados?.nome || ""
        ).trim();
        if (nomeCompleto) {
          setNomePacienteApi(nomeCompleto.split(" ")[0]);
        }
      } catch {
        // usa dados do token como fallback
      }
    }

    carregarNomePaciente();
    return () => {
      ativo = false;
    };
  }, []);

  const nomeUsuario = useMemo(() => {
    if (nomePacienteApi) return nomePacienteApi;
    const token = obterToken();
    const payload = token ? lerPayload(token) : null;
    if (payload?.nome) return String(payload.nome).split(" ")[0];
    if (payload?.email) return String(payload.email).split("@")[0];
    return "Paciente";
  }, [nomePacienteApi]);

  const mapaProfissionais = useMemo(() => {
    const mapa = new Map();
    profissionais.forEach((p, idx) => {
      mapa.set(String(p.id), p);
      mapa.set(
        normalizarUuid(p.id, "22222222-2222-4222-8222-").toLowerCase(),
        p
      );
      const uuidResolvido = resolverUuidProfissional(p, idx);
      if (uuidResolvido) {
        mapa.set(String(uuidResolvido).toLowerCase(), p);
      }
    });
    return mapa;
  }, [profissionais]);

  async function carregarConsultas() {
    setCarregandoAgenda(true);
    try {
      const resp = await fetchComSessao(`${API_URL}/agendamentos`);
      if (resp.ok) {
        const dados = await resp.json();
        setAgendamentos(Array.isArray(dados) ? dados : []);
      }
    } catch {
      /* mantém lista vazia se offline */
    } finally {
      setCarregandoAgenda(false);
    }
  }

  async function carregarPrescricoes() {
    setCarregandoExercicios(true);
    try {
      const resp = await fetchComSessao(
        `${API_URL}/exercicios/prescricoes?apenas_ativas=true`
      );
      if (resp.ok) {
        const dados = await resp.json();
        const lista = Array.isArray(dados) ? dados : [];
        setPrescricoes(lista);

        const hoje = hojeIso();
        const verificacoes = await Promise.all(
          lista.map(async (item) => {
            try {
              const rReg = await fetchComSessao(
                `${API_URL}/exercicios/prescricoes/${item.id}/registros`
              );
              if (!rReg.ok) return null;
              const regs = await rReg.json();
              const feitoHoje = Array.isArray(regs) && regs.some(
                (r) => r?.realizado_em && extrairDataLocalIso(r.realizado_em) === hoje
              );
              return feitoHoje ? item.id : null;
            } catch {
              return null;
            }
          })
        );
        setPraticasHojeIds(verificacoes.filter(Boolean));
      }
    } catch {
      /* serviço indisponível */
    } finally {
      setCarregandoExercicios(false);
    }
  }

  async function carregarCatalogosProfissionais() {
    try {
      const [esps, profs] = await Promise.all([
        listarEspecialidades().catch(() => []),
        listarProfissionais({ ativo: true }).catch(() => []),
      ]);
      setEspecialidades(Array.isArray(esps) ? esps : []);
      const listaProfs = Array.isArray(profs) ? profs : [];
      setProfissionais(listaProfs);
      if (listaProfs.length > 0) {
        setNovoAgendamento((prev) =>
          prev.profissional_id
            ? prev
            : { ...prev, profissional_id: String(listaProfs[0].id) }
        );
      }
    } catch {
      /* ignora falha se serviço estiver indisponível */
    }
  }

  useEffect(() => {
    carregarConsultas();
    carregarPrescricoes();
    carregarCatalogosProfissionais();

    const pacId = obterPacienteId();
    if (pacId) {
      setCarregandoReceitas(true);
      listarReceitas(pacId)
        .then((lista) => setReceitas(Array.isArray(lista) ? lista : []))
        .catch(() => setReceitas([]))
        .finally(() => setCarregandoReceitas(false));
    } else {
      setCarregandoReceitas(false);
    }

    const aoCriarAgendamentoChat = () => {
      carregarConsultas();
      setAbaConsultas("proximas");
    };
    window.addEventListener("orientasaude:agendamento-criado", aoCriarAgendamentoChat);
  }, []);

  useEffect(() => {
    const profId = novoAgendamento.profissional_id;
    if (!profId) {
      setDisponibilidadesProf([]);
      return;
    }

    let ativo = true;
    setCarregandoDisp(true);
    listarDisponibilidades(profId)
      .then((lista) => {
        if (ativo) setDisponibilidadesProf(Array.isArray(lista) ? lista : []);
      })
      .catch(() => {
        if (ativo) setDisponibilidadesProf([]);
      })
      .finally(() => {
        if (ativo) setCarregandoDisp(false);
      });

    return () => {
      ativo = false;
    };
  }, [novoAgendamento.profissional_id]);

  const profissionaisFiltrados = useMemo(() => {
    if (!novoAgendamento.especialidade_id) return profissionais;
    return profissionais.filter((p) =>
      Array.isArray(p.especialidades)
        ? p.especialidades.some(
            (e) => String(e.id) === String(novoAgendamento.especialidade_id)
          )
        : true
    );
  }, [profissionais, novoAgendamento.especialidade_id]);

  const proximasConsultas = useMemo(() => {
    return [...agendamentos]
      .filter((a) => ["agendado", "aguardando", "em_andamento"].includes(a.status))
      .sort((a, b) => new Date(a.data_hora) - new Date(b.data_hora));
  }, [agendamentos]);

  const historicoConsultas = useMemo(() => {
    return [...agendamentos]
      .filter((a) => !["agendado", "aguardando", "em_andamento"].includes(a.status))
      .sort((a, b) => new Date(b.data_hora) - new Date(a.data_hora));
  }, [agendamentos]);

  const proximaConsulta = proximasConsultas[0] || null;

  const infoDataProxima = useMemo(() => {
    if (!proximaConsulta?.data_hora) return null;
    const d = new Date(proximaConsulta.data_hora);
    if (Number.isNaN(d.getTime())) return null;
    return {
      mes: MESES_CURTOS[d.getMonth()],
      dia: String(d.getDate()).padStart(2, "0"),
      hora: formatarHoraIso(proximaConsulta.data_hora),
      dataCompleta: formatarDataCompleta(proximaConsulta.data_hora),
    };
  }, [proximaConsulta]);

  const calcularSlotsParaData = useMemo(() => {
    const hoje = hojeIso();
    return (dataIso) => {
      if (!novoAgendamento.profissional_id || !dataIso || dataIso < hoje) {
        return [];
      }

      const janelas = calcularJanelasDeDisponibilidade(
        disponibilidadesProf,
        dataIso
      );

      const intervalosOcupados = horariosOcupadosProf
        .filter((oc) => extrairDataLocalIso(oc.data_hora) === dataIso)
        .map((oc) => {
          const d = new Date(oc.data_hora);
          const ini = d.getHours() * 60 + d.getMinutes();
          return { inicio: ini, fim: ini + (Number(oc.duracao_minutos) || 20) };
        });

      const agora = new Date();
      const ehHoje = dataIso === hoje;
      const minAgora = agora.getHours() * 60 + agora.getMinutes();

      const slotsMap = new Map();
      for (const janela of janelas) {
        for (let m = janela.inicio; m + 20 <= janela.fim; m += 20) {
          const hora = minutosParaHora(m);
          if (slotsMap.has(hora)) continue;
          const passadoHoje = ehHoje && m <= minAgora;
          const ocupado = intervalosOcupados.some(
            (oc) => m < oc.fim && m + 20 > oc.inicio
          );
          slotsMap.set(hora, {
            hora,
            fim: minutosParaHora(m + 20),
            disponivel: !passadoHoje && !ocupado,
            motivo: passadoHoje ? "Encerrado" : ocupado ? "Ocupado" : "Livre",
          });
        }
      }

      return Array.from(slotsMap.values()).sort((a, b) =>
        a.hora.localeCompare(b.hora)
      );
    };
  }, [novoAgendamento.profissional_id, disponibilidadesProf, horariosOcupadosProf]);

  const celulasMesPaciente = useMemo(
    () => construirGradeMes(anoMesCalendario.ano, anoMesCalendario.mes),
    [anoMesCalendario]
  );

  const resumoDiasMes = useMemo(() => {
    const mapa = {};
    if (!novoAgendamento.profissional_id) return mapa;
    for (const cel of celulasMesPaciente) {
      if (!cel) continue;
      const slots = calcularSlotsParaData(cel.dataIso);
      const livres = slots.filter((s) => s.disponivel).length;
      const ocupados = slots.filter((s) => s.motivo === "Ocupado").length;
      const encerrados = slots.filter((s) => s.motivo === "Encerrado").length;
      const encerradoHoje =
        slots.length > 0 && livres === 0 && encerrados === slots.length;
      mapa[cel.dataIso] = {
        total: slots.length,
        livres,
        ocupados,
        atende: slots.length > 0 && !encerradoHoje,
        encerradoHoje,
      };
    }
    return mapa;
  }, [celulasMesPaciente, novoAgendamento.profissional_id, calcularSlotsParaData]);

  useEffect(() => {
    if (!novoAgendamento.profissional_id || carregandoDisp || carregandoOcupados) {
      return;
    }
    const hoje = hojeIso();
    const dataAtual = novoAgendamento.data;
    const infoAtual = dataAtual ? resumoDiasMes[dataAtual] : null;
    if (dataAtual && dataAtual >= hoje && infoAtual && infoAtual.livres > 0) {
      return;
    }

    const primeiroDiaLivre = celulasMesPaciente.find(
      (cel) =>
        cel &&
        cel.dataIso >= hoje &&
        (resumoDiasMes[cel.dataIso]?.livres || 0) > 0
    );
    if (primeiroDiaLivre) {
      setNovoAgendamento((prev) =>
        prev.data === primeiroDiaLivre.dataIso
          ? prev
          : { ...prev, data: primeiroDiaLivre.dataIso, horario: "" }
      );
    }
  }, [
    novoAgendamento.profissional_id,
    novoAgendamento.data,
    carregandoDisp,
    carregandoOcupados,
    celulasMesPaciente,
    resumoDiasMes,
  ]);

  const gradeHorariosDisponiveis = useMemo(
    () => calcularSlotsParaData(novoAgendamento.data),
    [calcularSlotsParaData, novoAgendamento.data]
  );

  function nomeDoProfissional(profId) {
    const chave = String(profId || "").trim();
    const prof =
      mapaProfissionais.get(chave) ||
      mapaProfissionais.get(chave.toLowerCase()) ||
      mapaProfissionais.get(
        normalizarUuid(chave, "22222222-2222-4222-8222-").toLowerCase()
      );
    if (!prof) return "Profissional da clínica";
    const esp =
      Array.isArray(prof.especialidades) && prof.especialidades.length > 0
        ? ` · ${prof.especialidades[0].nome}`
        : "";
    return `${prof.nome}${esp}`;
  }

  async function handleCriarConsultaPaciente(e) {
    e.preventDefault();
    if (salvandoAgendamento) return;

    const pacienteRaw = obterPacienteId();
    if (!pacienteRaw) {
      showToast("Não foi possível identificar sua conta. Faça login novamente.");
      return;
    }

    if (
      !novoAgendamento.profissional_id ||
      !novoAgendamento.data ||
      !novoAgendamento.horario
    ) {
      showToast("Selecione o profissional, a data e o horário desejado.");
      return;
    }

    const dataHora = new Date(
      `${novoAgendamento.data}T${novoAgendamento.horario}:00`
    );
    if (Number.isNaN(dataHora.getTime()) || dataHora <= new Date()) {
      showToast("Escolha uma data e um horário no futuro.");
      return;
    }

    const pacienteId = normalizarUuid(
      pacienteRaw,
      "11111111-1111-4111-8111-"
    );
    const profissionalId = resolverUuidDoProfissional(
      novoAgendamento.profissional_id
    );

    setSalvandoAgendamento(true);
    try {
      const resp = await fetchComSessao(`${API_URL}/agendamentos`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          paciente_id: pacienteId,
          profissional_id: profissionalId,
          data_hora: dataHora.toISOString(),
          duracao_minutos: 20,
          modalidade: novoAgendamento.modalidade,
        }),
      });

      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        const msg =
          typeof data.detail === "string"
            ? data.detail
            : Array.isArray(data.detail)
              ? data.detail.map((d) => d.msg).join(" ")
              : "Não foi possível agendar a consulta.";
        throw new Error(msg);
      }

      setAgendamentos((prev) => [...prev, data]);
      setMostrarAgendar(false);
      setAbaConsultas("proximas");
      setNovoAgendamento({
        especialidade_id: "",
        profissional_id: "",
        modalidade: "presencial",
        data: "",
        horario: "",
      });
      showToast("Consulta agendada com sucesso!");
    } catch (err) {
      showToast(err.message || "Erro ao agendar consulta.");
    } finally {
      setSalvandoAgendamento(false);
    }
  }

  async function handleConfirmarRemarcacao(consulta) {
    if (!remarcarForm.data || !remarcarForm.horario) {
      showToast("Informe a nova data e o novo horário.");
      return;
    }

    const novaDataHora = new Date(
      `${remarcarForm.data}T${remarcarForm.horario}:00`
    );
    if (Number.isNaN(novaDataHora.getTime()) || novaDataHora <= new Date()) {
      showToast("Escolha uma nova data e horário no futuro.");
      return;
    }

    setBusyId(consulta.id);
    try {
      const resp = await fetchComSessao(
        `${API_URL}/agendamentos/${consulta.id}/remarcar`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ data_hora: novaDataHora.toISOString() }),
        }
      );

      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        const msg =
          typeof data.detail === "string"
            ? data.detail
            : Array.isArray(data.detail)
              ? data.detail.map((d) => d.msg).join(" ")
              : "Não foi possível remarcar a consulta.";
        throw new Error(msg);
      }

      setAgendamentos((prev) => [
        ...prev.map((item) =>
          item.id === consulta.id ? { ...item, status: "remarcado" } : item
        ),
        data,
      ]);
      setRemarcandoId(null);
      setRemarcarForm({ data: "", horario: "" });
      showToast("Consulta remarcada com sucesso!");
    } catch (err) {
      showToast(err.message || "Erro ao remarcar consulta.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleCancelarConsulta(consulta) {
    if (busyId === consulta.id) return;
    setBusyId(consulta.id);
    try {
      const resp = await fetchComSessao(
        `${API_URL}/agendamentos/${consulta.id}/cancelar`,
        { method: "PATCH" }
      );
      if (!resp.ok) {
        const errData = await resp.json().catch(() => ({}));
        throw new Error(
          errData.detail || "Não foi possível cancelar o agendamento."
        );
      }
      const atualizado = await resp.json();
      setAgendamentos((prev) =>
        prev.map((item) => (item.id === consulta.id ? atualizado : item))
      );
      showToast("Consulta cancelada com sucesso.");
    } catch (err) {
      showToast(err.message || "Erro ao cancelar consulta.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleRegistrarPraticaExercicio(prescricao) {
    if (registrandoPrescricaoId === prescricao.id) return;
    setRegistrandoPrescricaoId(prescricao.id);
    try {
      const resp = await fetchComSessao(
        `${API_URL}/exercicios/prescricoes/${prescricao.id}/registros`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            observacoes: "Prática concluída pelo portal do paciente.",
          }),
        }
      );
      if (!resp.ok) {
        const errData = await resp.json().catch(() => ({}));
        throw new Error(
          errData.detail || "Não foi possível registrar a prática."
        );
      }
      setPraticasHojeIds((prev) =>
        prev.includes(prescricao.id) ? prev : [...prev, prescricao.id]
      );
      showToast(`Exercício "${prescricao.exercicio?.nome}" registrado!`);
    } catch (err) {
      showToast(err.message || "Erro ao registrar prática.");
    } finally {
      setRegistrandoPrescricaoId(null);
    }
  }

  const listaBaseConsultas =
    abaConsultas === "proximas" ? proximasConsultas : historicoConsultas;

  const listaExibida = useMemo(() => {
    const termo = buscaConsultas.trim().toLowerCase();
    return listaBaseConsultas.filter((c) => {
      if (abaConsultas === "historico" && filtroStatusHistorico !== "todos") {
        if (filtroStatusHistorico === "concluidas" && c.status !== "concluido") {
          return false;
        }
        if (
          filtroStatusHistorico === "canceladas" &&
          !["cancelado", "nao_compareceu", "remarcado"].includes(c.status)
        ) {
          return false;
        }
      }
      if (termo) {
        const profTexto = nomeDoProfissional(c.profissional_id).toLowerCase();
        const dataTexto = formatarDataCompleta(c.data_hora).toLowerCase();
        const horaTexto = formatarHoraIso(c.data_hora).toLowerCase();
        if (
          !profTexto.includes(termo) &&
          !dataTexto.includes(termo) &&
          !horaTexto.includes(termo)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [
    listaBaseConsultas,
    abaConsultas,
    filtroStatusHistorico,
    buscaConsultas,
    mapaProfissionais,
  ]);

  const CONSULTAS_POR_PAGINA = 3;
  const totalPaginasConsultas = Math.max(
    1,
    Math.ceil(listaExibida.length / CONSULTAS_POR_PAGINA)
  );
  const paginaConsultasSegura = Math.min(
    paginaConsultas,
    totalPaginasConsultas
  );
  const consultasPaginadas = useMemo(() => {
    const inicio = (paginaConsultasSegura - 1) * CONSULTAS_POR_PAGINA;
    return listaExibida.slice(inicio, inicio + CONSULTAS_POR_PAGINA);
  }, [listaExibida, paginaConsultasSegura]);

  const indiceExercicioSeguro =
    prescricoes.length > 0
      ? Math.min(indiceExercicio, prescricoes.length - 1)
      : 0;
  const prescricaoAtual = prescricoes[indiceExercicioSeguro] || null;

  function irExercicioAnterior() {
    if (prescricoes.length <= 1) return;
    setConfirmandoExId(null);
    setIndiceExercicio((atual) =>
      atual <= 0 ? prescricoes.length - 1 : atual - 1
    );
  }

  function irProximoExercicio() {
    if (prescricoes.length <= 1) return;
    setConfirmandoExId(null);
    setIndiceExercicio((atual) =>
      atual >= prescricoes.length - 1 ? 0 : atual + 1
    );
  }

  return (
    <div className="patient-page-stack">
      <section className="patient-welcome">
        <div>
          <span className="eyebrow">PORTAL DO PACIENTE</span>

          <h2>
            Olá, {nomeUsuario} <span aria-hidden="true">👋</span>
          </h2>

          <p>
            Acompanhe suas consultas, entre em teleatendimentos e registre
            seus exercícios terapêuticos prescritos.
          </p>
        </div>

        {!mostrarAgendar && (
          <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
            <Btn
              variant="primary"
              onClick={() => {
                setNovoAgendamento((prev) => ({
                  ...prev,
                  profissional_id:
                    prev.profissional_id ||
                    (profissionais[0] ? String(profissionais[0].id) : ""),
                }));
                setMostrarAgendar(true);
              }}
            >
              + Agendar consulta
            </Btn>
          </div>
        )}
      </section>

      {mostrarAgendar && (
        <Card
          title="Agendar nova consulta"
          description="Escolha a especialidade, o profissional, a modalidade e o horário dentro dos turnos de atendimento."
        >
          <form onSubmit={handleCriarConsultaPaciente}>
            <div className="patient-grid patient-grid-personal">
              {especialidades.length > 0 && (
                <label className="patient-field">
                  <span>Especialidade</span>
                  <select
                    value={novoAgendamento.especialidade_id}
                    onChange={(e) => {
                      const espId = e.target.value;
                      const compat = !espId
                        ? profissionais
                        : profissionais.filter((p) =>
                            Array.isArray(p.especialidades)
                              ? p.especialidades.some(
                                  (esp) => String(esp.id) === String(espId)
                                )
                              : false
                          );
                      setNovoAgendamento((prev) => ({
                        ...prev,
                        especialidade_id: espId,
                        profissional_id: compat.some(
                          (p) => String(p.id) === String(prev.profissional_id)
                        )
                          ? prev.profissional_id
                          : compat[0]
                            ? String(compat[0].id)
                            : "",
                        horario: "",
                      }));
                    }}
                  >
                    <option value="">Todas as especialidades</option>
                    {especialidades.map((esp) => (
                      <option key={esp.id} value={esp.id}>
                        {esp.nome}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <label className="patient-field">
                <span>Profissional</span>
                {profissionaisFiltrados.length > 0 ? (
                  <select
                    value={novoAgendamento.profissional_id}
                    onChange={(e) =>
                      setNovoAgendamento((prev) => ({
                        ...prev,
                        profissional_id: e.target.value,
                      }))
                    }
                    required
                  >
                    <option value="">Selecione o profissional...</option>
                    {profissionaisFiltrados.map((prof) => (
                      <option key={prof.id} value={prof.id}>
                        {prof.nome}
                      </option>
                    ))}
                  </select>
                ) : (
                  <select value="" disabled>
                    <option value="">
                      Nenhum profissional nesta especialidade
                    </option>
                  </select>
                )}
              </label>

              <label className="patient-field">
                <span>Modalidade</span>
                <select
                  value={novoAgendamento.modalidade}
                  onChange={(e) =>
                    setNovoAgendamento((prev) => ({
                      ...prev,
                      modalidade: e.target.value,
                    }))
                  }
                >
                  <option value="presencial">Presencial</option>
                  <option value="teleconsulta">Teleconsulta (Online)</option>
                </select>
              </label>

                          </div>

            {true && (
              <div
                style={{
                  marginTop: "16px",
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
                  gap: "16px",
                  alignItems: "start",
                }}
              >
                {/* CALENDÁRIO MENSAL DE DISPONIBILIDADE */}
                <div
                  style={{
                    padding: "14px",
                    borderRadius: "12px",
                    background: "#ffffff",
                    border: "1px solid #e2e8f0",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      marginBottom: "10px",
                    }}
                  >
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() =>
                        setAnoMesCalendario((prev) => {
                          const d = new Date(prev.ano, prev.mes - 1, 1);
                          return { ano: d.getFullYear(), mes: d.getMonth() };
                        })
                      }
                    >
                      ‹
                    </button>
                    <strong style={{ fontSize: "0.95rem", color: "#0f172a" }}>
                      {NOMES_MESES[anoMesCalendario.mes]} {anoMesCalendario.ano}
                    </strong>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() =>
                        setAnoMesCalendario((prev) => {
                          const d = new Date(prev.ano, prev.mes + 1, 1);
                          return { ano: d.getFullYear(), mes: d.getMonth() };
                        })
                      }
                    >
                      ›
                    </button>
                  </div>

                  {/* Legenda */}
                  <div
                    style={{
                      display: "flex",
                      gap: "12px",
                      fontSize: "0.75rem",
                      color: "#475569",
                      marginBottom: "10px",
                      flexWrap: "wrap",
                    }}
                  >
                    <span style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
                      <span style={{ width: 10, height: 10, borderRadius: 3, background: "#dcfce7", border: "1px solid #16a34a" }} />
                      Disponível
                    </span>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
                      <span style={{ width: 10, height: 10, borderRadius: 3, background: "#fee2e2", border: "1px solid #dc2626" }} />
                      Lotado
                    </span>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
                      <span style={{ width: 10, height: 10, borderRadius: 3, background: "#f1f5f9", border: "1px solid #cbd5e1" }} />
                      Sem atendimento
                    </span>
                  </div>

                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(7, 1fr)",
                      gap: "4px",
                      textAlign: "center",
                      fontSize: "0.75rem",
                      fontWeight: 600,
                      color: "#64748b",
                      marginBottom: "6px",
                    }}
                  >
                    {CABECALHO_SEMANA.map((dia) => (
                      <div key={dia}>{dia}</div>
                    ))}
                  </div>

                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(7, 1fr)",
                      gap: "5px",
                    }}
                  >
                    {celulasMesPaciente.map((cel, idx) => {
                      if (!cel) return <div key={`empty-${idx}`} />;
                      const hoje = hojeIso();
                      const passado = cel.dataIso < hoje;
                      const info = resumoDiasMes[cel.dataIso] || {
                        total: 0,
                        livres: 0,
                        ocupados: 0,
                        atende: false,
                      };
                      const temVaga = !passado && info.livres > 0;
                      const lotado = !passado && info.atende && info.livres === 0;
                      const selecionada = novoAgendamento.data === cel.dataIso;

                      let bg = "#f8fafc";
                      let border = "1px solid #e2e8f0";
                      let color = "#94a3b8";

                      if (temVaga) {
                        bg = selecionada ? "#0284c7" : "#f0fdf4";
                        border = selecionada ? "2px solid #0369a1" : "1px solid #86efac";
                        color = selecionada ? "#ffffff" : "#166534";
                      } else if (lotado) {
                        bg = selecionada ? "#b91c1c" : "#fef2f2";
                        border = "1px solid #fecaca";
                        color = selecionada ? "#ffffff" : "#b91c1c";
                      }

                      return (
                        <button
                          key={cel.dataIso}
                          type="button"
                          disabled={passado || !info.atende}
                          onClick={() =>
                            setNovoAgendamento((prev) => ({
                              ...prev,
                              data: cel.dataIso,
                              horario: "",
                            }))
                          }
                          style={{
                            padding: "6px 2px",
                            borderRadius: "8px",
                            background: bg,
                            border,
                            color,
                            cursor: temVaga || lotado ? "pointer" : "not-allowed",
                            display: "flex",
                            flexDirection: "column",
                            alignItems: "center",
                            minHeight: "46px",
                            justifyContent: "center",
                          }}
                        >
                          <strong style={{ fontSize: "0.85rem" }}>{cel.dia}</strong>
                          <small style={{ fontSize: "0.65rem", lineHeight: 1.1 }}>
                            {passado
                              ? ""
                              : temVaga
                                ? `${info.livres} livre${info.livres > 1 ? "s" : ""}`
                                : info.encerradoHoje
                                  ? "Encerrado"
                                  : lotado
                                    ? "Lotado"
                                    : "—"}
                          </small>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* HORÁRIOS DO DIA SELECIONADO */}
                <div
                  style={{
                    padding: "14px",
                    borderRadius: "12px",
                    background: "#f8fafc",
                    border: "1px solid #e2e8f0",
                    minHeight: "100%",
                  }}
                >
                  {!novoAgendamento.data ? (
                    <div style={{ padding: "24px 8px", textAlign: "center", color: "#64748b" }}>
                      <strong>Selecione uma data no calendário</strong>
                      <p style={{ fontSize: "0.85rem", marginTop: "6px" }}>
                        Os dias em verde mostram quantos horários livres o profissional possui.
                      </p>
                    </div>
                  ) : (
                    <>
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          marginBottom: "10px",
                          flexWrap: "wrap",
                          gap: "6px",
                        }}
                      >
                        <strong style={{ fontSize: "0.92rem", color: "#0f172a" }}>
                          Horários em{" "}
                          {formatarDataCompleta(`${novoAgendamento.data}T12:00:00`)} (
                          {labelDiaSemana(diaSemanaDeData(novoAgendamento.data))})
                        </strong>
                      </div>

                      {carregandoDisp || carregandoOcupados ? (
                        <p style={{ fontSize: "0.9rem", color: "#475569" }}>
                          Consultando horários...
                        </p>
                      ) : gradeHorariosDisponiveis.length === 0 ? (
                        <p style={{ fontSize: "0.9rem", color: "#b45309" }}>
                          Nenhum horário disponível nesta data.
                        </p>
                      ) : (
                        <div
                          style={{
                            display: "grid",
                            gridTemplateColumns:
                              "repeat(auto-fill, minmax(96px, 1fr))",
                            gap: "8px",
                          }}
                        >
                          {gradeHorariosDisponiveis.map((slot) => {
                            const selecionado =
                              novoAgendamento.horario === slot.hora;
                            return (
                              <button
                                key={slot.hora}
                                type="button"
                                disabled={!slot.disponivel}
                                onClick={() =>
                                  setNovoAgendamento((prev) => ({
                                    ...prev,
                                    horario: slot.hora,
                                  }))
                                }
                                style={{
                                  padding: "8px 6px",
                                  borderRadius: "8px",
                                  border: selecionado
                                    ? "2px solid #0284c7"
                                    : slot.disponivel
                                      ? "1px solid #86efac"
                                      : "1px solid #fecaca",
                                  background: !slot.disponivel
                                    ? "#fef2f2"
                                    : selecionado
                                      ? "#e0f2fe"
                                      : "#ffffff",
                                  color: !slot.disponivel
                                    ? "#b91c1c"
                                    : selecionado
                                      ? "#0369a1"
                                      : "#166534",
                                  cursor: slot.disponivel ? "pointer" : "not-allowed",
                                  textAlign: "center",
                                  fontWeight: selecionado ? 700 : 600,
                                  textDecoration: !slot.disponivel
                                    ? "line-through"
                                    : "none",
                                }}
                              >
                                <div>{slot.hora}</div>
                                <small style={{ fontSize: "0.7rem" }}>
                                  {selecionado ? "✓ Escolhido" : slot.motivo}
                                </small>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            )}

            <div className="patient-form-footer" style={{ marginTop: "12px" }}>
              <span />
              <div className="patient-form-buttons">
                <Btn
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setMostrarAgendar(false)}
                >
                  Cancelar
                </Btn>
                <Btn type="submit" size="sm" disabled={salvandoAgendamento}>
                  {salvandoAgendamento ? "Agendando..." : "Confirmar consulta"}
                </Btn>
              </div>
            </div>
          </form>
        </Card>
      )}

      <div className="patient-content-grid portal-dashboard-grid">
        <div className="portal-dashboard-left">
          <section className="patient-metric-grid portal-left-metrics">
            <div className="patient-metric-card portal-compact-metric">
              <div className="patient-metric-top">
                <span className="patient-metric-icon metric-icon-purple">
                  ◷
                </span>
                <span className="patient-metric-label">Próxima consulta</span>
              </div>

              <div className="next-appointment-time">
                {carregandoAgenda
                  ? "..."
                  : infoDataProxima
                    ? infoDataProxima.hora
                    : "--:--"}
              </div>

              <strong className="next-appointment-date">
                {carregandoAgenda
                  ? "Carregando agenda..."
                  : infoDataProxima
                    ? `${infoDataProxima.dataCompleta} · ${
                        proximaConsulta.modalidade === "teleconsulta"
                          ? "Teleconsulta"
                          : "Presencial"
                      }`
                    : "Nenhuma consulta agendada"}
              </strong>

              <p>
                {proximaConsulta
                  ? nomeDoProfissional(proximaConsulta.profissional_id)
                  : "Clique em '+ Agendar consulta' para marcar."}
              </p>
            </div>

            <div className="patient-metric-card portal-compact-metric portal-receitas-metric-card">
              <div className="patient-metric-top portal-receitas-metric-top">
                <div className="portal-receitas-metric-title">
                  <span className="patient-metric-icon metric-icon-green">
                    📄
                  </span>
                  <span className="patient-metric-label">Minhas receitas</span>
                </div>
                <button
                  type="button"
                  className="portal-ex-all-link"
                  onClick={() => navigate("/portal/receitas")}
                >
                  Ver →
                </button>
              </div>

              <div className="patient-metric-value">
                {carregandoReceitas ? "..." : receitas.length}
              </div>

              <p>
                {carregandoReceitas
                  ? "Carregando receitas..."
                  : receitas.length > 0
                    ? `Última: ${
                        receitas[0]?.nome_arquivo ||
                        receitas[0]?.titulo ||
                        "Receita disponível"
                      }`
                    : "Nenhuma receita emitida ainda."}
              </p>
            </div>
          </section>

          <Card
            title="Minhas consultas"
          action={
            <div className="portal-tabs-group">
              <Btn
                size="sm"
                variant={abaConsultas === "proximas" ? "primary" : "secondary"}
                onClick={() => {
                  setAbaConsultas("proximas");
                  setPaginaConsultas(1);
                }}
              >
                Próximas ({proximasConsultas.length})
              </Btn>
              <Btn
                size="sm"
                variant={abaConsultas === "historico" ? "primary" : "secondary"}
                onClick={() => {
                  setAbaConsultas("historico");
                  setPaginaConsultas(1);
                }}
              >
                Histórico ({historicoConsultas.length})
              </Btn>
            </div>
          }
        >
          {(abaConsultas === "historico" && historicoConsultas.length > 0) ||
          listaBaseConsultas.length > CONSULTAS_POR_PAGINA ? (
            <div className="portal-appt-toolbar">
              {abaConsultas === "historico" && historicoConsultas.length > 0 ? (
                <div className="portal-appt-filter-pills" role="group">
                  {[
                    { id: "todos", label: "Todas" },
                    { id: "concluidas", label: "Concluídas" },
                    { id: "canceladas", label: "Canceladas" },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      className={`portal-mini-pill ${
                        filtroStatusHistorico === f.id
                          ? "portal-mini-pill-active"
                          : ""
                      }`}
                      onClick={() => {
                        setFiltroStatusHistorico(f.id);
                        setPaginaConsultas(1);
                      }}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              ) : (
                <span className="portal-appt-count-hint">
                  {listaExibida.length} consulta(s) agendada(s)
                </span>
              )}

              {listaBaseConsultas.length > CONSULTAS_POR_PAGINA && (
                <input
                  type="search"
                  className="portal-appt-search"
                  placeholder="Buscar médico ou data..."
                  value={buscaConsultas}
                  onChange={(e) => {
                    setBuscaConsultas(e.target.value);
                    setPaginaConsultas(1);
                  }}
                />
              )}
            </div>
          ) : null}

          {carregandoAgenda ? (
            <p>Carregando suas consultas...</p>
          ) : listaExibida.length === 0 ? (
            <div className="portal-empty-inline">
              <p>
                {buscaConsultas.trim() ||
                (abaConsultas === "historico" &&
                  filtroStatusHistorico !== "todos")
                  ? "Nenhuma consulta encontrada para esse filtro."
                  : abaConsultas === "proximas"
                    ? "Você não possui consultas futuras agendadas."
                    : "Ainda não há consultas no seu histórico."}
              </p>
            </div>
          ) : (
            <div className="portal-appt-stack">
              {consultasPaginadas.map((consulta) => {
                const d = new Date(consulta.data_hora);
                const mes = Number.isNaN(d.getTime())
                  ? "---"
                  : MESES_CURTOS[d.getMonth()];
                const dia = Number.isNaN(d.getTime())
                  ? "--"
                  : String(d.getDate()).padStart(2, "0");
                const hora = formatarHoraIso(consulta.data_hora);
                const statusInfo = STATUS_CONFIG[consulta.status] || {
                  label: consulta.status,
                  bg: "#f3f4f6",
                  color: "#374151",
                };
                const ativa = ["agendado", "aguardando"].includes(
                  consulta.status
                );
                const estaRemarcando = remarcandoId === consulta.id;

                return (
                  <div key={consulta.id} className="portal-appt-card">
                    <div className="portal-appt-main">
                      <div className="patient-appointment-date portal-appt-date-compact">
                        <span>{mes}</span>
                        <strong>{dia}</strong>
                      </div>

                      <div className="portal-appt-body">
                        <div className="portal-appt-top-line">
                          <strong>
                            {nomeDoProfissional(consulta.profissional_id)}
                          </strong>
                          <span
                            className="portal-appt-status"
                            style={{
                              backgroundColor: statusInfo.bg,
                              color: statusInfo.color,
                            }}
                          >
                            {statusInfo.label}
                          </span>
                        </div>

                        <span className="portal-appt-meta">
                          {formatarDataCompleta(consulta.data_hora)} às{" "}
                          <strong>{hora}</strong> · {consulta.duracao_minutos}{" "}
                          min ·{" "}
                          {consulta.modalidade === "teleconsulta"
                            ? "Teleconsulta"
                            : "Presencial"}
                        </span>
                      </div>

                      {ativa && (
                        <div className="portal-appt-actions">
                          {consulta.modalidade === "teleconsulta" &&
                            consulta.link_teleconsulta && (
                              <a
                                href={consulta.link_teleconsulta}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="portal-appt-btn portal-appt-btn-video"
                              >
                                📹 Entrar
                              </a>
                            )}

                          <button
                            type="button"
                            className={`portal-appt-btn ${
                              estaRemarcando ? "portal-appt-btn-active" : ""
                            }`}
                            onClick={() => {
                              if (estaRemarcando) {
                                setRemarcandoId(null);
                              } else {
                                setRemarcandoId(consulta.id);
                                setRemarcarForm({ data: "", horario: "" });
                              }
                            }}
                          >
                            ↻ Remarcar
                          </button>

                          <button
                            type="button"
                            className="portal-appt-btn portal-appt-btn-danger"
                            disabled={busyId === consulta.id}
                            onClick={() => handleCancelarConsulta(consulta)}
                          >
                            {busyId === consulta.id
                              ? "Cancelando..."
                              : "✕ Cancelar"}
                          </button>
                        </div>
                      )}
                    </div>

                    {ativa &&
                      consulta.modalidade === "teleconsulta" &&
                      !consulta.link_teleconsulta && (
                        <small className="portal-appt-tele-hint">
                          Link da sala virtual liberado antes do atendimento.
                        </small>
                      )}

                    {estaRemarcando && (
                      <div className="portal-appt-reschedule">
                        <strong>
                          Nova data e horário com{" "}
                          {nomeDoProfissional(consulta.profissional_id)}:
                        </strong>

                        <SeletorAgendaProfissional
                          profissionalId={consulta.profissional_id}
                          profissionalRegistroId={
                            mapaProfissionais.get(
                              String(
                                consulta.profissional_id || ""
                              ).toLowerCase()
                            )?.id || null
                          }
                          profissionalUuid={resolverUuidDoProfissional(
                            consulta.profissional_id
                          )}
                          dataSelecionada={remarcarForm.data}
                          horarioSelecionado={remarcarForm.horario}
                          ignorarHorarioIso={consulta.data_hora}
                          onSelecionarData={(novaData) =>
                            setRemarcarForm({ data: novaData, horario: "" })
                          }
                          onSelecionarHorario={(novoHorario) =>
                            setRemarcarForm((prev) => ({
                              ...prev,
                              horario: novoHorario,
                            }))
                          }
                        />

                        <div className="portal-appt-reschedule-footer">
                          <Btn
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => setRemarcandoId(null)}
                          >
                            Fechar
                          </Btn>
                          <Btn
                            size="sm"
                            disabled={
                              busyId === consulta.id ||
                              !remarcarForm.data ||
                              !remarcarForm.horario
                            }
                            onClick={() => handleConfirmarRemarcacao(consulta)}
                          >
                            {busyId === consulta.id
                              ? "Remarcando..."
                              : "Confirmar nova data"}
                          </Btn>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}

              {totalPaginasConsultas > 1 && (
                <div className="portal-appt-pagination">
                  <span className="portal-appt-page-info">
                    {(paginaConsultasSegura - 1) * CONSULTAS_POR_PAGINA + 1}–
                    {Math.min(
                      paginaConsultasSegura * CONSULTAS_POR_PAGINA,
                      listaExibida.length
                    )}{" "}
                    de {listaExibida.length}
                  </span>

                  <div className="portal-appt-page-controls">
                    <button
                      type="button"
                      className="portal-carousel-arrow"
                      aria-label="Página anterior de consultas"
                      disabled={paginaConsultasSegura <= 1}
                      onClick={() =>
                        setPaginaConsultas((p) => Math.max(1, p - 1))
                      }
                    >
                      ‹
                    </button>

                    <span className="portal-appt-page-counter">
                      Página {paginaConsultasSegura} de {totalPaginasConsultas}
                    </span>

                    <button
                      type="button"
                      className="portal-carousel-arrow"
                      aria-label="Próxima página de consultas"
                      disabled={paginaConsultasSegura >= totalPaginasConsultas}
                      onClick={() =>
                        setPaginaConsultas((p) =>
                          Math.min(totalPaginasConsultas, p + 1)
                        )
                      }
                    >
                      ›
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
          </Card>
        </div>

        <div className="patient-side-stack">
          <Card
            className="patient-exercises-card"
            title="Exercícios terapêuticos"
            action={
              <div className="portal-ex-header-right">
                <span className="date-pill">
                  {praticasHojeIds.length}/{prescricoes.length} hoje
                </span>
                {prescricoes.length > 0 && (
                  <button
                    type="button"
                    className="portal-ex-all-link"
                    onClick={() => navigate("/portal/exercicios")}
                  >
                    Ver todos →
                  </button>
                )}
              </div>
            }
          >
            {carregandoExercicios ? (
              <p>Carregando exercícios prescritos...</p>
            ) : !prescricaoAtual ? (
              <p>Nenhum exercício terapêutico prescrito até o momento.</p>
            ) : (
              <div className="portal-ex-carousel">
                <div className="portal-carousel-nav">
                  <button
                    type="button"
                    className="portal-carousel-arrow"
                    aria-label="Exercício anterior"
                    disabled={prescricoes.length <= 1}
                    onClick={irExercicioAnterior}
                  >
                    ‹
                  </button>

                  <div className="portal-carousel-indicator">
                    <strong>
                      Exercício {indiceExercicioSeguro + 1} de{" "}
                      {prescricoes.length}
                    </strong>
                    {prescricoes.length > 1 && (
                      <div
                        className="portal-carousel-dots"
                        role="tablist"
                        aria-label="Navegar entre exercícios"
                      >
                        {prescricoes.map((item, idx) => {
                          const concluidoItem = praticasHojeIds.includes(
                            item.id
                          );
                          const ativoDot = idx === indiceExercicioSeguro;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              role="tab"
                              aria-selected={ativoDot}
                              aria-label={`Ir para exercício ${idx + 1}`}
                              onClick={() => {
                                setConfirmandoExId(null);
                                setIndiceExercicio(idx);
                              }}
                              className={`portal-carousel-dot ${
                                ativoDot ? "portal-carousel-dot-active" : ""
                              } ${
                                concluidoItem ? "portal-carousel-dot-done" : ""
                              }`}
                            />
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    className="portal-carousel-arrow"
                    aria-label="Próximo exercício"
                    disabled={prescricoes.length <= 1}
                    onClick={irProximoExercicio}
                  >
                    ›
                  </button>
                </div>

                {(() => {
                  const feito = praticasHojeIds.includes(prescricaoAtual.id);
                  const enviando =
                    registrandoPrescricaoId === prescricaoAtual.id;
                  const pedindoConfirmacao =
                    confirmandoExId === prescricaoAtual.id;

                  return (
                    <article
                      key={prescricaoAtual.id}
                      className={`portal-ex-slide ${
                        feito ? "portal-ex-slide-done" : ""
                      }`}
                    >
                      <div className="portal-ex-slide-top">
                        <span
                          className={`portal-ex-step-num ${
                            feito ? "portal-ex-step-num-done" : ""
                          }`}
                        >
                          {feito
                            ? "✓"
                            : String(indiceExercicioSeguro + 1).padStart(
                                2,
                                "0"
                              )}
                        </span>

                        <span
                          className={`portal-ex-status-pill ${
                            feito
                              ? "portal-ex-status-done"
                              : "portal-ex-status-pending"
                          }`}
                        >
                          {feito ? "Concluído hoje" : "Pendente hoje"}
                        </span>
                      </div>

                      <h4 className="portal-ex-title">
                        {prescricaoAtual.exercicio?.nome || "Exercício"}
                      </h4>

                      {prescricaoAtual.frequencia && (
                        <span className="portal-ex-freq">
                          ◷ {prescricaoAtual.frequencia}
                        </span>
                      )}

                      {prescricaoAtual.exercicio?.descricao && (
                        <p className="portal-ex-desc">
                          {prescricaoAtual.exercicio.descricao}
                        </p>
                      )}

                      <div className="portal-ex-footer">
                        {prescricaoAtual.exercicio?.link_video ? (
                          <a
                            href={prescricaoAtual.exercicio.link_video}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="portal-ex-video-link"
                          >
                            ▶ Demonstração
                          </a>
                        ) : (
                          <span />
                        )}

                        {feito ? (
                          <span className="portal-ex-done-label">
                            ✓ Registrado hoje
                          </span>
                        ) : pedindoConfirmacao ? (
                          <div className="portal-ex-confirm-box">
                            <Btn
                              size="sm"
                              disabled={enviando}
                              onClick={async () => {
                                await handleRegistrarPraticaExercicio(
                                  prescricaoAtual
                                );
                                setConfirmandoExId(null);
                              }}
                            >
                              {enviando ? "Salvando..." : "Confirmar"}
                            </Btn>
                            <Btn
                              size="sm"
                              variant="secondary"
                              disabled={enviando}
                              onClick={() => setConfirmandoExId(null)}
                            >
                              Cancelar
                            </Btn>
                          </div>
                        ) : (
                          <Btn
                            size="sm"
                            onClick={() =>
                              setConfirmandoExId(prescricaoAtual.id)
                            }
                          >
                            Marcar como feito
                          </Btn>
                        )}
                      </div>
                    </article>
                  );
                })()}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}