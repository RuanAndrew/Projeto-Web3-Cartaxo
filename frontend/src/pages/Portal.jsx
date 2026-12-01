import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";

import { useToast } from "../components/ToastProvider.jsx";
import Card from "../components/Card.jsx";
import Btn from "../components/Btn.jsx";
import {
  DIAS_SEMANA,
  diaSemanaDeData,
  formatHora,
  hojeIso,
  listarDisponibilidades,
  listarEspecialidades,
  listarProfissionais,
} from "../services/profissionaisApi.js";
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

  const { showToast } = useToast();
  const navigate = useNavigate();

  const nomeUsuario = useMemo(() => {
    const token = obterToken();
    const payload = token ? lerPayload(token) : null;
    if (payload?.nome) return String(payload.nome).split(" ")[0];
    if (payload?.email) return String(payload.email).split("@")[0];
    return "Paciente";
  }, []);

  const mapaProfissionais = useMemo(() => {
    const mapa = new Map();
    profissionais.forEach((p) => {
      mapa.set(String(p.id), p);
      mapa.set(normalizarUuid(p.id, "22222222-2222-4222-8222-"), p);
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
        setPrescricoes(Array.isArray(dados) ? dados : []);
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
      setProfissionais(Array.isArray(profs) ? profs : []);
    } catch {
      /* ignora falha se serviço estiver indisponível */
    }
  }

  useEffect(() => {
    carregarConsultas();
    carregarPrescricoes();
    carregarCatalogosProfissionais();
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

  const turnosDoDiaSelecionado = useMemo(() => {
    if (!novoAgendamento.data || disponibilidadesProf.length === 0) return [];
    const dia = diaSemanaDeData(novoAgendamento.data);
    return disponibilidadesProf.filter((d) => d.dia_semana === dia);
  }, [novoAgendamento.data, disponibilidadesProf]);

  function nomeDoProfissional(profId) {
    const prof = mapaProfissionais.get(String(profId));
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
    const profissionalId = normalizarUuid(
      novoAgendamento.profissional_id,
      "22222222-2222-4222-8222-"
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

      setAgendamentos((prev) =>
        prev.map((item) => (item.id === consulta.id ? data : item))
      );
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

        <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
          <Btn
            variant={mostrarAgendar ? "secondary" : "primary"}
            onClick={() => setMostrarAgendar((prev) => !prev)}
          >
            {mostrarAgendar ? "Fechar formulário" : "+ Agendar consulta"}
          </Btn>
        </div>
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
                    onChange={(e) =>
                      setNovoAgendamento((prev) => ({
                        ...prev,
                        especialidade_id: e.target.value,
                        profissional_id: "",
                      }))
                    }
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
                  <input
                    type="text"
                    placeholder="ID do profissional"
                    value={novoAgendamento.profissional_id}
                    onChange={(e) =>
                      setNovoAgendamento((prev) => ({
                        ...prev,
                        profissional_id: e.target.value,
                      }))
                    }
                    required
                  />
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

              <label className="patient-field">
                <span>Data</span>
                <input
                  type="date"
                  min={hojeIso()}
                  value={novoAgendamento.data}
                  onChange={(e) =>
                    setNovoAgendamento((prev) => ({
                      ...prev,
                      data: e.target.value,
                    }))
                  }
                  required
                />
              </label>

              <label className="patient-field">
                <span>Horário</span>
                <input
                  type="time"
                  value={novoAgendamento.horario}
                  onChange={(e) =>
                    setNovoAgendamento((prev) => ({
                      ...prev,
                      horario: e.target.value,
                    }))
                  }
                  required
                />
              </label>
            </div>

            {novoAgendamento.profissional_id && (
              <div
                style={{
                  marginTop: "12px",
                  padding: "10px 14px",
                  borderRadius: "8px",
                  background: "#f8fafc",
                  border: "1px solid #e2e8f0",
                  fontSize: "0.9rem",
                }}
              >
                {carregandoDisp ? (
                  <span>Verificando horários de atendimento do profissional...</span>
                ) : disponibilidadesProf.length > 0 ? (
                  <div>
                    <strong>Turnos configurados pelo profissional:</strong>{" "}
                    {disponibilidadesProf
                      .map(
                        (d) =>
                          `${labelDiaSemana(d.dia_semana)} (${formatHora(
                            d.hora_inicio
                          )}–${formatHora(d.hora_fim)})`
                      )
                      .join(" · ")}
                    {novoAgendamento.data &&
                      turnosDoDiaSelecionado.length === 0 && (
                        <p style={{ color: "#b45309", marginTop: "4px" }}>
                          Atenção: o profissional não possui turno configurado
                          para {labelDiaSemana(diaSemanaDeData(novoAgendamento.data))}.
                        </p>
                      )}
                  </div>
                ) : (
                  <span>
                    Nenhum turno restrito cadastrado para este profissional.
                  </span>
                )}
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
              {abaConsultas === "proximas" && (
                <Btn
                  size="sm"
                  onClick={() => setMostrarAgendar(true)}
                  style={{ marginTop: "8px" }}
                >
                  + Agendar minha consulta
                </Btn>
              )}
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
                          gap: "8px",
                          marginTop: "12px",
                          paddingTop: "10px",
                          borderTop: "1px dashed #cbd5e1",
                        }}
                      >
                        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                          <input
                            type="date"
                            min={hojeIso()}
                            value={remarcarForm.data}
                            onChange={(e) =>
                              setRemarcarForm((prev) => ({
                                ...prev,
                                data: e.target.value,
                              }))
                            }
                          />
                          <input
                            type="time"
                            value={remarcarForm.horario}
                            onChange={(e) =>
                              setRemarcarForm((prev) => ({
                                ...prev,
                                horario: e.target.value,
                              }))
                            }
                          />
                        </div>
                        <div style={{ display: "flex", gap: "8px" }}>
                          <Btn
                            size="sm"
                            disabled={busyId === consulta.id}
                            onClick={() => handleConfirmarRemarcacao(consulta)}
                          >
                            Salvar nova data
                          </Btn>
                          <Btn
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => setRemarcandoId(null)}
                          >
                            Voltar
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

          <Card title="Acesso rápido">
            <div className="patient-shortcuts">
              <button
                type="button"
                onClick={() => {
                  carregarConsultas();
                  carregarPrescricoes();
                }}
              >
                <span>↻</span>
                <strong>Atualizar dados</strong>
                <span aria-hidden="true">→</span>
              </button>

              <button
                type="button"
                onClick={() => navigate("/portal/receitas")}
              >
                <span>＋</span>
                <strong>Minhas receitas</strong>
                <span aria-hidden="true">→</span>
              </button>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}