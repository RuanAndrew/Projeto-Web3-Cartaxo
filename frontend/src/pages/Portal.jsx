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
    .filter((f) => f.fimMin - f.inicioMin >= 30);

  const faixasDoDia = validas.filter((d) =>
    d.data_atendimento ? d.data_atendimento === dataIso : d.dia_semana === diaSem
  );

  if (faixasDoDia.length > 0) {
    return faixasDoDia.map((f) => ({ inicio: f.inicioMin, fim: f.fimMin }));
  }

  const temGradeSemanal = validas.some((d) => !d.data_atendimento);
  if (!temGradeSemanal) {
    return [{ inicio: 8 * 60, fim: 17 * 60 }];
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
          return { inicio: ini, fim: ini + (Number(oc.duracao_minutos) || 30) };
        });

      const agora = new Date();
      const ehHoje = dataIso === hoje;
      const minAgora = agora.getHours() * 60 + agora.getMinutes();

      const slotsMap = new Map();
      for (const janela of janelas) {
        for (let m = janela.inicio; m + 30 <= janela.fim; m += 30) {
          const hora = minutosParaHora(m);
          if (slotsMap.has(hora)) continue;
          const passadoHoje = ehHoje && m <= minAgora;
          const ocupado = intervalosOcupados.some(
            (oc) => m < oc.fim && m + 30 > oc.inicio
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
  const [busyId, setBusyId] = useState(null);

  const [prescricoes, setPrescricoes] = useState([]);
  const [carregandoExercicios, setCarregandoExercicios] = useState(true);
  const [registrandoPrescricaoId, setRegistrandoPrescricaoId] = useState(null);
  const [praticasHojeIds, setPraticasHojeIds] = useState([]);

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
          return { inicio: ini, fim: ini + (Number(oc.duracao_minutos) || 30) };
        });

      const agora = new Date();
      const ehHoje = dataIso === hoje;
      const minAgora = agora.getHours() * 60 + agora.getMinutes();

      const slotsMap = new Map();
      for (const janela of janelas) {
        for (let m = janela.inicio; m + 30 <= janela.fim; m += 30) {
          const hora = minutosParaHora(m);
          if (slotsMap.has(hora)) continue;
          const passadoHoje = ehHoje && m <= minAgora;
          const ocupado = intervalosOcupados.some(
            (oc) => m < oc.fim && m + 30 > oc.inicio
          );
          slotsMap.set(hora, {
            hora,
            fim: minutosParaHora(m + 30),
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
          duracao_minutos: 30,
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

  const listaExibida =
    abaConsultas === "proximas" ? proximasConsultas : historicoConsultas;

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

      <section className="patient-metric-grid">
        <div className="patient-metric-card">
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

        <div className="patient-metric-card">
          <div className="patient-metric-top">
            <span className="patient-metric-icon">📅</span>
            <span className="patient-metric-label">Consultas ativas</span>
          </div>

          <div className="patient-metric-value">
            {proximasConsultas.length}
          </div>

          <p>
            {historicoConsultas.length > 0
              ? `${historicoConsultas.length} registro(s) no histórico.`
              : "Seus próximos atendimentos agendados."}
          </p>
        </div>

        <div className="patient-metric-card">
          <div className="patient-metric-top">
            <span className="patient-metric-icon metric-icon-green">✓</span>
            <span className="patient-metric-label">
              Exercícios prescritos
            </span>
          </div>

          <div className="patient-metric-value">
            {praticasHojeIds.length}
            <span> / {prescricoes.length}</span>
          </div>

          <p>
            {carregandoExercicios
              ? "Sincronizando prescrições..."
              : prescricoes.length > 0
                ? "Práticas registradas hoje no portal."
                : "Nenhuma prescrição ativa no momento."}
          </p>
        </div>
      </section>

      <div className="patient-content-grid">
        <Card
          title="Minhas consultas"
          description="Gerencie seus agendamentos futuros ou consulte atendimentos anteriores."
          action={
            <div style={{ display: "flex", gap: "6px" }}>
              <Btn
                size="sm"
                variant={abaConsultas === "proximas" ? "primary" : "secondary"}
                onClick={() => setAbaConsultas("proximas")}
              >
                Próximas ({proximasConsultas.length})
              </Btn>
              <Btn
                size="sm"
                variant={abaConsultas === "historico" ? "primary" : "secondary"}
                onClick={() => setAbaConsultas("historico")}
              >
                Histórico ({historicoConsultas.length})
              </Btn>
            </div>
          }
        >
          {carregandoAgenda ? (
            <p>Carregando suas consultas...</p>
          ) : listaExibida.length === 0 ? (
            <div style={{ padding: "12px 0" }}>
              <p>
                {abaConsultas === "proximas"
                  ? "Você não possui consultas futuras agendadas."
                  : "Ainda não há consultas concluídas ou canceladas no seu histórico."}
              </p>
              
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
              {listaExibida.map((consulta) => {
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
                const ativa = ["agendado", "aguardando"].includes(consulta.status);

                return (
                  <div
                    key={consulta.id}
                    style={{
                      border: "1px solid #e2e8f0",
                      borderRadius: "12px",
                      padding: "14px",
                      background: "#ffffff",
                    }}
                  >
                    <div className="patient-appointment">
                      <div className="patient-appointment-date">
                        <span>{mes}</span>
                        <strong>{dia}</strong>
                      </div>

                      <div className="patient-appointment-info" style={{ flex: 1 }}>
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: "8px",
                            flexWrap: "wrap",
                          }}
                        >
                          <strong>
                            {nomeDoProfissional(consulta.profissional_id)}
                          </strong>
                          <span
                            style={{
                              backgroundColor: statusInfo.bg,
                              color: statusInfo.color,
                              padding: "2px 10px",
                              borderRadius: "999px",
                              fontSize: "0.78rem",
                              fontWeight: 600,
                            }}
                          >
                            {statusInfo.label}
                          </span>
                        </div>

                        <span>
                          {formatarDataCompleta(consulta.data_hora)} às {hora} ·{" "}
                          {consulta.duracao_minutos} min ·{" "}
                          {consulta.modalidade === "teleconsulta"
                            ? "Teleconsulta Online"
                            : "Presencial"}
                        </span>
                      </div>
                    </div>

                    {ativa && consulta.modalidade === "teleconsulta" && (
                      <div style={{ marginTop: "10px" }}>
                        {consulta.link_teleconsulta ? (
                          <a
                            href={consulta.link_teleconsulta}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn btn-primary btn-block"
                          >
                            📹 Entrar na Teleconsulta
                          </a>
                        ) : (
                          <small style={{ color: "#64748b" }}>
                            O link da sala virtual será liberado pelo
                            profissional antes do atendimento.
                          </small>
                        )}
                      </div>
                    )}

                    {remarcandoId === consulta.id && (
                      <div
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: "10px",
                          marginTop: "12px",
                          paddingTop: "12px",
                          borderTop: "1px dashed #cbd5e1",
                        }}
                      >
                        <strong style={{ fontSize: "0.9rem", color: "#0f172a" }}>
                          Escolha a nova data e horário com {nomeDoProfissional(consulta.profissional_id)}:
                        </strong>

                        <SeletorAgendaProfissional
                          profissionalId={consulta.profissional_id}
                          profissionalRegistroId={
                            mapaProfissionais.get(
                              String(consulta.profissional_id || "").toLowerCase()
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

                        <div style={{ display: "flex", gap: "8px", justifyContent: "flex-end" }}>
                          <Btn
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => setRemarcandoId(null)}
                          >
                            Voltar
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

                    {ativa && (
                      <>
                        <div className="appointment-divider" />
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            gap: "8px",
                            flexWrap: "wrap",
                          }}
                        >
                          <button
                            type="button"
                            className="patient-text-action"
                            onClick={() => {
                              setRemarcandoId(consulta.id);
                              setRemarcarForm({ data: "", horario: "" });
                            }}
                          >
                            Remarcar <span aria-hidden="true">↻</span>
                          </button>

                          <button
                            type="button"
                            className="patient-text-action"
                            disabled={busyId === consulta.id}
                            onClick={() => handleCancelarConsulta(consulta)}
                          >
                            {busyId === consulta.id
                              ? "Cancelando..."
                              : "Cancelar consulta"}{" "}
                            <span aria-hidden="true">✕</span>
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        <div className="patient-side-stack">
          <Card
            className="patient-exercises-card"
            title="Exercícios terapêuticos"
            description="Prescrições enviadas pelo seu profissional."
            action={
              <span className="date-pill">
                {praticasHojeIds.length}/{prescricoes.length}
              </span>
            }
          >
            {carregandoExercicios ? (
              <p>Carregando exercícios prescritos...</p>
            ) : prescricoes.length === 0 ? (
              <p>
                Nenhum exercício terapêutico foi prescrito para sua conta até
                o momento.
              </p>
            ) : (
              <div className="exercise-list">
                {prescricoes.map((prescricao) => {
                  const feito = praticasHojeIds.includes(prescricao.id);
                  const enviando = registrandoPrescricaoId === prescricao.id;

                  return (
                    <div
                      key={prescricao.id}
                      className={`exercise-row ${
                        feito ? "exercise-row-completed" : ""
                      }`}
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "stretch",
                        gap: "8px",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "flex-start",
                          gap: "8px",
                        }}
                      >
                        <span className="exercise-copy">
                          <strong>
                            {prescricao.exercicio?.nome || "Exercício"}
                          </strong>
                          <small>{prescricao.exercicio?.descricao}</small>
                        </span>
                        <span className="exercise-duration">
                          {prescricao.frequencia}
                        </span>
                      </div>

                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: "8px",
                        }}
                      >
                        {prescricao.exercicio?.link_video ? (
                          <a
                            href={prescricao.exercicio.link_video}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ fontSize: "0.85rem", fontWeight: 600 }}
                          >
                            ▶ Ver vídeo demonstrativo
                          </a>
                        ) : (
                          <span />
                        )}

                        <Btn
                          size="sm"
                          variant={feito ? "secondary" : "primary"}
                          disabled={feito || enviando}
                          onClick={() =>
                            handleRegistrarPraticaExercicio(prescricao)
                          }
                        >
                          {feito
                            ? "✓ Registrado hoje"
                            : enviando
                              ? "Salvando..."
                              : "Marcar como feito"}
                        </Btn>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}