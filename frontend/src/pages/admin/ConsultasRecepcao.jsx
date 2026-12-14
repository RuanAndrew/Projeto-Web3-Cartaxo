import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";

import Btn from "../../components/Btn.jsx";
import SearchableCombobox, {
  iniciaisDeNome,
  normalizarTextoBusca,
} from "../../components/SearchableCombobox.jsx";
import {
  formatDataBR,
  formatDataExtenso,
  hojeIso,
  listarProfissionais,
  somarDiasIso,
} from "../../services/profissionaisApi.js";
import {
  garantirSessaoValida,
  obterToken,
  removerToken,
} from "../../utils/auth.js";
import { resolverUuidProfissional } from "../../utils/profissionalUuid.js";

const API_URL = (
  import.meta.env.VITE_API_URL || "http://localhost:8000"
).replace(/\/$/, "");

const FILTROS_STATUS = [
  { id: "todos", label: "Todas" },
  { id: "confirmed", label: "Programadas" },
  { id: "completed", label: "Realizadas" },
  { id: "cancelled", label: "Canceladas" },
  { id: "noshow", label: "Não compareceu" },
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

function obterNomePaciente(pac) {
  return String(pac?.nome_completo || pac?.nome || "").trim();
}

function formatarCpf(cpf = "") {
  const digitos = String(cpf || "").replace(/\D/g, "");
  if (digitos.length !== 11) return "";
  return digitos.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
}

function extrairDataLocalIso(isoDateTime) {
  if (!isoDateTime) return "";
  const d = new Date(isoDateTime);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
    2,
    "0"
  )}-${String(d.getDate()).padStart(2, "0")}`;
}

function extrairHoraLocal(isoDateTime) {
  if (!isoDateTime) return "--:--";
  const d = new Date(isoDateTime);
  if (Number.isNaN(d.getTime())) return "--:--";
  return `${String(d.getHours()).padStart(2, "0")}:${String(
    d.getMinutes()
  ).padStart(2, "0")}`;
}

function horarioParaMinutos(horaStr = "") {
  const [h, m] = String(horaStr).slice(0, 5).split(":").map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

function classificarStatus(statusBruto, dataPassada) {
  const st = String(statusBruto || "agendado").toLowerCase();
  const efetivo =
    dataPassada && (st === "agendado" || st === "aguardando") ? "cancelado" : st;
  if (efetivo === "concluido" || efetivo === "concluída") {
    return { label: "Realizada", key: "completed" };
  }
  if (efetivo === "nao_compareceu") {
    return { label: "Não compareceu", key: "noshow" };
  }
  if (efetivo === "cancelado") {
    return { label: "Cancelada", key: "cancelled" };
  }
  if (efetivo === "remarcado") {
    return { label: "Remarcada", key: "rescheduled" };
  }
  return { label: "Programada", key: "confirmed" };
}

export default function ConsultasRecepcao() {
  const navigate = useNavigate();
  const hoje = useMemo(() => hojeIso(), []);

  const [modo, setModo] = useState("paciente"); // "paciente" | "profissional"
  const [pacientes, setPacientes] = useState([]);
  const [profissionais, setProfissionais] = useState([]);
  const [agendamentos, setAgendamentos] = useState([]);
  const [carregando, setCarregando] = useState(true);

  const [pacienteId, setPacienteId] = useState("");
  const [termoPaciente, setTermoPaciente] = useState("");

  const [profissionalId, setProfissionalId] = useState("");
  const [termoProfissional, setTermoProfissional] = useState("");

  const [filtroStatus, setFiltroStatus] = useState("todos");
  const [filtroData, setFiltroData] = useState("");
  const [pagina, setPagina] = useState(1);
  const ITENS_POR_PAGINA = 8;

  const carregarTudo = useCallback(async () => {
    setCarregando(true);
    try {
      const [respPac, respAg, profsBase] = await Promise.all([
        fetchComSessao(`${API_URL}/api/v1/pacientes?limit=100`).catch(
          () => null
        ),
        fetchComSessao(`${API_URL}/agendamentos`).catch(() => null),
        listarProfissionais({ limit: 200 }).catch(() => []),
      ]);

      if (respPac && respPac.ok) {
        const dadosPac = await respPac.json();
        const lista = Array.isArray(dadosPac)
          ? dadosPac
          : Array.isArray(dadosPac?.items)
            ? dadosPac.items
            : [];
        setPacientes(lista);
      }

      if (respAg && respAg.ok) {
        const dadosAg = await respAg.json();
        if (Array.isArray(dadosAg)) setAgendamentos(dadosAg);
      }

      const listaProfs = (Array.isArray(profsBase) ? profsBase : []).map(
        (p, idx) => ({
          ...p,
          uuid: resolverUuidProfissional(p, idx),
        })
      );
      setProfissionais(listaProfs);
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    carregarTudo();
  }, [carregarTudo]);

  useEffect(() => {
    const termo = termoPaciente.trim();
    if (!termo) return;
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ limit: "30", busca: termo });
        const resp = await fetchComSessao(
          `${API_URL}/api/v1/pacientes?${params.toString()}`
        );
        if (resp.ok) {
          const dados = await resp.json();
          const lista = Array.isArray(dados)
            ? dados
            : Array.isArray(dados?.items)
              ? dados.items
              : [];
          if (lista.length > 0) {
            setPacientes((prev) => {
              const porId = new Map();
              for (const item of [...lista, ...prev]) {
                if (item?.id) porId.set(String(item.id), item);
              }
              return Array.from(porId.values());
            });
          }
        }
      } catch {
        /* mantém cache atual */
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [termoPaciente]);

  useEffect(() => {
    setPagina(1);
  }, [modo, pacienteId, profissionalId, filtroStatus, filtroData]);

  const mapaPacientes = useMemo(() => {
    const mapa = new Map();
    for (const p of pacientes) {
      if (p?.id) mapa.set(String(p.id).toLowerCase(), p);
      if (p?.user_account_id) {
        mapa.set(String(p.user_account_id).toLowerCase(), p);
      }
    }
    return mapa;
  }, [pacientes]);

  const mapaProfissionais = useMemo(() => {
    const mapa = new Map();
    for (const p of profissionais) {
      if (p?.id) mapa.set(String(p.id), p);
      if (p?.uuid) mapa.set(String(p.uuid).toLowerCase(), p);
      if (p?.usuario_id) mapa.set(String(p.usuario_id).toLowerCase(), p);
    }
    return mapa;
  }, [profissionais]);

  const opcoesPacientes = useMemo(() => {
    const termo = normalizarTextoBusca(termoPaciente);
    const digitos = termoPaciente.replace(/\D/g, "");
    return pacientes
      .filter((p) => {
        if (!termo && !digitos) return true;
        const nome = normalizarTextoBusca(obterNomePaciente(p));
        const cpf = String(p?.cpf || "").replace(/\D/g, "");
        return (
          (termo && nome.includes(termo)) || (digitos && cpf.includes(digitos))
        );
      })
      .sort((a, b) =>
        obterNomePaciente(a).localeCompare(obterNomePaciente(b), "pt-BR")
      )
      .slice(0, 30)
      .map((p) => {
        const nome = obterNomePaciente(p);
        const cpfFmt = formatarCpf(p?.cpf);
        return {
          value: String(p.id),
          label: nome,
          initials: iniciaisDeNome(nome),
          badge: cpfFmt || "",
          subtitle: cpfFmt ? `CPF ${cpfFmt}` : p?.email || "",
        };
      });
  }, [pacientes, termoPaciente]);

  const pacienteSelecionado = useMemo(
    () => pacientes.find((p) => String(p.id) === String(pacienteId)) || null,
    [pacientes, pacienteId]
  );

  const opcaoPacienteSelecionado = useMemo(() => {
    if (!pacienteSelecionado) return null;
    const nome = obterNomePaciente(pacienteSelecionado);
    return {
      value: String(pacienteSelecionado.id),
      label: nome,
      initials: iniciaisDeNome(nome),
      badge: formatarCpf(pacienteSelecionado.cpf),
    };
  }, [pacienteSelecionado]);

  const opcoesProfissionais = useMemo(() => {
    const termo = normalizarTextoBusca(termoProfissional);
    return profissionais
      .filter((p) => {
        if (!termo) return true;
        const nome = normalizarTextoBusca(p.nome);
        const doc = normalizarTextoBusca(p.documento_registro);
        const esps = (p.especialidades || [])
          .map((e) => normalizarTextoBusca(e.nome))
          .join(" ");
        return (
          nome.includes(termo) || doc.includes(termo) || esps.includes(termo)
        );
      })
      .sort((a, b) => String(a.nome).localeCompare(String(b.nome), "pt-BR"))
      .slice(0, 30)
      .map((p) => ({
        value: String(p.id),
        label: p.nome,
        initials: iniciaisDeNome(p.nome),
        badge: p.documento_registro || "",
        subtitle: (p.especialidades || []).map((e) => e.nome).join(", "),
      }));
  }, [profissionais, termoProfissional]);

  const profissionalSelecionado = useMemo(
    () =>
      profissionais.find((p) => String(p.id) === String(profissionalId)) ||
      null,
    [profissionais, profissionalId]
  );

  const opcaoProfissionalSelecionado = useMemo(() => {
    if (!profissionalSelecionado) return null;
    return {
      value: String(profissionalSelecionado.id),
      label: profissionalSelecionado.nome,
      initials: iniciaisDeNome(profissionalSelecionado.nome),
      badge: profissionalSelecionado.documento_registro || "",
    };
  }, [profissionalSelecionado]);

  const consultasDoAlvo = useMemo(() => {
    const alvoAtivo =
      modo === "paciente" ? pacienteSelecionado : profissionalSelecionado;
    if (!alvoAtivo) return [];

    const idsPacienteAlvo = new Set(
      modo === "paciente"
        ? [
            String(pacienteSelecionado.id || "").toLowerCase(),
            String(pacienteSelecionado.user_account_id || "").toLowerCase(),
          ].filter(Boolean)
        : []
    );

    const idsProfAlvo = new Set(
      modo === "profissional"
        ? [
            String(profissionalSelecionado.uuid || "").toLowerCase(),
            String(profissionalSelecionado.usuario_id || "").toLowerCase(),
          ].filter(Boolean)
        : []
    );

    return agendamentos
      .filter((apt) => {
        if (modo === "paciente") {
          return idsPacienteAlvo.has(
            String(apt.paciente_id || "").toLowerCase()
          );
        }
        return idsProfAlvo.has(
          String(apt.profissional_id || "").toLowerCase()
        );
      })
      .map((apt) => {
        const dataIso = extrairDataLocalIso(apt.data_hora);
        const horaIni = extrairHoraLocal(apt.data_hora);
        const dur = Number(apt.duracao_minutos) || 20;
        const minFim = horarioParaMinutos(horaIni) + dur;
        const horaFim = `${String(Math.floor(minFim / 60)).padStart(
          2,
          "0"
        )}:${String(minFim % 60).padStart(2, "0")}`;
        const dataPassada = Boolean(dataIso && dataIso < hoje);
        const statusInfo = classificarStatus(apt.status, dataPassada);
        const pac =
          mapaPacientes.get(String(apt.paciente_id || "").toLowerCase()) ||
          null;
        const prof =
          mapaProfissionais.get(
            String(apt.profissional_id || "").toLowerCase()
          ) || null;

        return {
          id: apt.id,
          dataIso,
          horaIni,
          horaFim,
          duracao: dur,
          modalidade:
            apt.modalidade === "teleconsulta" ? "Teleconsulta" : "Presencial",
          statusLabel: statusInfo.label,
          statusKey: statusInfo.key,
          pacienteNome: obterNomePaciente(pac) || "Paciente",
          profissionalNome: prof?.nome || "Profissional de Saúde",
          especialidade: prof?.especialidades?.[0]?.nome || "",
        };
      })
      .sort((a, b) => {
        if (a.dataIso !== b.dataIso) {
          return b.dataIso.localeCompare(a.dataIso);
        }
        return a.horaIni.localeCompare(b.horaIni);
      });
  }, [
    modo,
    pacienteSelecionado,
    profissionalSelecionado,
    agendamentos,
    hoje,
    mapaPacientes,
    mapaProfissionais,
  ]);

  const resumoAlvo = useMemo(() => {
    let programadas = 0;
    let realizadas = 0;
    let canceladas = 0;
    let faltas = 0;
    for (const c of consultasDoAlvo) {
      if (c.statusKey === "completed") realizadas += 1;
      else if (c.statusKey === "cancelled") canceladas += 1;
      else if (c.statusKey === "noshow") faltas += 1;
      else programadas += 1;
    }
    return {
      total: consultasDoAlvo.length,
      programadas,
      realizadas,
      canceladas,
      faltas,
    };
  }, [consultasDoAlvo]);

  const consultasFiltradas = useMemo(() => {
    return consultasDoAlvo.filter((c) => {
      if (filtroStatus !== "todos" && c.statusKey !== filtroStatus) {
        return false;
      }
      if (filtroData && c.dataIso !== filtroData) {
        return false;
      }
      return true;
    });
  }, [consultasDoAlvo, filtroStatus, filtroData]);

  const totalPaginas = Math.max(
    1,
    Math.ceil(consultasFiltradas.length / ITENS_POR_PAGINA)
  );
  const paginaSegura = Math.min(pagina, totalPaginas);
  const consultasPaginadas = useMemo(() => {
    const ini = (paginaSegura - 1) * ITENS_POR_PAGINA;
    return consultasFiltradas.slice(ini, ini + ITENS_POR_PAGINA);
  }, [consultasFiltradas, paginaSegura]);

  const temAlvoSelecionado = Boolean(
    modo === "paciente" ? pacienteSelecionado : profissionalSelecionado
  );

  return (
    <div className="page-stack">
      <section className="card">
        <div className="rec-lookup-topbar">
          <div className="rec-lookup-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={modo === "paciente"}
              className={`rec-lookup-tab ${
                modo === "paciente" ? "rec-lookup-tab-active" : ""
              }`}
              onClick={() => {
                setModo("paciente");
                setFiltroStatus("todos");
                setFiltroData("");
              }}
            >
              Histórico do Paciente
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={modo === "profissional"}
              className={`rec-lookup-tab ${
                modo === "profissional" ? "rec-lookup-tab-active" : ""
              }`}
              onClick={() => {
                setModo("profissional");
                setFiltroStatus("todos");
                setFiltroData("");
              }}
            >
              Agenda do Profissional
            </button>
          </div>

          <div className="rec-lookup-search-box">
            {modo === "paciente" ? (
              <SearchableCombobox
                id="recepcao-busca-paciente"
                placeholder="Buscar paciente por nome ou CPF..."
                value={pacienteId}
                options={opcoesPacientes}
                selectedOption={opcaoPacienteSelecionado}
                hintText="Nome ou CPF"
                emptyMessage="Nenhum paciente encontrado."
                onSearchChange={setTermoPaciente}
                onSelect={(val) => setPacienteId(val)}
              />
            ) : (
              <SearchableCombobox
                id="recepcao-busca-profissional"
                placeholder="Buscar profissional por nome ou CRM..."
                value={profissionalId}
                options={opcoesProfissionais}
                selectedOption={opcaoProfissionalSelecionado}
                hintText="Nome, registro ou especialidade"
                emptyMessage="Nenhum profissional encontrado."
                onSearchChange={setTermoProfissional}
                onSelect={(val) => setProfissionalId(val)}
              />
            )}
          </div>

          {modo === "profissional" && profissionalSelecionado && (
            <Btn
              variant="outline"
              size="sm"
              onClick={() =>
                navigate(
                  `/recepcao/agenda/calendario?profissional=${profissionalSelecionado.id}`
                )
              }
            >
              📅 Ver no Calendário
            </Btn>
          )}
        </div>

        {!temAlvoSelecionado ? (
          <div className="rec-lookup-empty">
            <span className="rec-lookup-empty-icon" aria-hidden="true">
              ⌕
            </span>
            <strong>
              {modo === "paciente"
                ? "Selecione um paciente para ver o histórico de atendimentos"
                : "Selecione um profissional para ver a agenda"}
            </strong>
          </div>
        ) : (
          <div className="rec-lookup-results">
            <div className="rec-lookup-summary-row">
              <div className="rec-lookup-target-info">
                <span className="patient-mini-avatar" aria-hidden="true">
                  {iniciaisDeNome(
                    modo === "paciente"
                      ? obterNomePaciente(pacienteSelecionado)
                      : profissionalSelecionado.nome
                  )}
                </span>
                <div>
                  <strong>
                    {modo === "paciente"
                      ? obterNomePaciente(pacienteSelecionado)
                      : profissionalSelecionado.nome}
                  </strong>
                  <small>
                    {modo === "paciente"
                      ? formatarCpf(pacienteSelecionado.cpf) ||
                        pacienteSelecionado.email ||
                        "Paciente"
                      : [
                          profissionalSelecionado.documento_registro,
                          (profissionalSelecionado.especialidades || [])
                            .map((e) => e.nome)
                            .join(", "),
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                  </small>
                </div>
              </div>

              <div className="history-kpi-bar">
                <span className="calendar-summary-chip calendar-summary-chip-confirmed">
                  ◷ Programadas: {resumoAlvo.programadas}
                </span>
                <span className="calendar-summary-chip calendar-summary-chip-completed">
                  ✓ Realizadas: {resumoAlvo.realizadas}
                </span>
                <span className="calendar-summary-chip calendar-summary-chip-cancelled">
                  ✕ Canceladas: {resumoAlvo.canceladas}
                </span>
                <span className="calendar-summary-chip calendar-summary-chip-noshow">
                  ⊘ Não compareceu: {resumoAlvo.faltas}
                </span>
              </div>
            </div>

            <div className="rec-lookup-filters">
              <div className="records-specialty-pills" role="group">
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

              <div className="rec-lookup-date-filters">
                <button
                  type="button"
                  className={`date-shortcut-chip ${
                    filtroData === hoje ? "date-shortcut-chip-active" : ""
                  }`}
                  onClick={() => setFiltroData(filtroData === hoje ? "" : hoje)}
                >
                  Hoje
                </button>
                <button
                  type="button"
                  className={`date-shortcut-chip ${
                    filtroData === somarDiasIso(hoje, 1)
                      ? "date-shortcut-chip-active"
                      : ""
                  }`}
                  onClick={() => {
                    const amanha = somarDiasIso(hoje, 1);
                    setFiltroData(filtroData === amanha ? "" : amanha);
                  }}
                >
                  Amanhã
                </button>
                <input
                  type="date"
                  className="form-input history-date-input"
                  aria-label="Filtrar por data"
                  value={filtroData}
                  onChange={(e) => setFiltroData(e.target.value)}
                />
                {filtroData && (
                  <button
                    type="button"
                    className="btn btn-sm btn-secondary"
                    onClick={() => setFiltroData("")}
                  >
                    Limpar
                  </button>
                )}
              </div>
            </div>

            {carregando ? (
              <div className="rec-lookup-empty">
                <strong>Carregando consultas...</strong>
              </div>
            ) : consultasFiltradas.length === 0 ? (
              <div className="rec-lookup-empty">
                <strong>Nenhuma consulta encontrada para este filtro.</strong>
              </div>
            ) : (
              <>
                <div className="rec-lookup-list">
                  {consultasPaginadas.map((item) => (
                    <article
                      key={item.id}
                      className={`calendar-history-item calendar-history-item-${item.statusKey} rec-lookup-row`}
                    >
                      <div className="rec-lookup-date-col">
                        <strong>{formatDataBR(item.dataIso)}</strong>
                        <span>
                          {item.horaIni} – {item.horaFim}
                        </span>
                      </div>

                      <div className="rec-lookup-main-col">
                        <strong>
                          {modo === "paciente"
                            ? item.profissionalNome
                            : item.pacienteNome}
                        </strong>
                        <small>
                          {formatDataExtenso(item.dataIso)} · {item.modalidade}
                          {modo === "paciente" && item.especialidade
                            ? ` · ${item.especialidade}`
                            : ""}
                        </small>
                      </div>

                      <span className={`status-pill status-${item.statusKey}`}>
                        {item.statusLabel}
                      </span>
                    </article>
                  ))}
                </div>

                {totalPaginas > 1 && (
                  <div className="admin-users-pagination reception-users-pagination">
                    <span className="admin-users-pagination-info">
                      Exibindo{" "}
                      <strong>
                        {(paginaSegura - 1) * ITENS_POR_PAGINA + 1}–
                        {Math.min(
                          paginaSegura * ITENS_POR_PAGINA,
                          consultasFiltradas.length
                        )}
                      </strong>{" "}
                      de <strong>{consultasFiltradas.length}</strong>{" "}
                      consulta(s)
                    </span>

                    <nav className="admin-users-pagination-nav">
                      <button
                        type="button"
                        className="admin-page-btn"
                        disabled={paginaSegura <= 1}
                        onClick={() => setPagina((p) => Math.max(1, p - 1))}
                      >
                        ‹ Anterior
                      </button>

                      {Array.from({ length: totalPaginas }, (_, i) => i + 1).map(
                        (num) => (
                          <button
                            key={num}
                            type="button"
                            className={`admin-page-num-btn ${
                              paginaSegura === num
                                ? "admin-page-num-btn-active"
                                : ""
                            }`}
                            onClick={() => setPagina(num)}
                          >
                            {num}
                          </button>
                        )
                      )}

                      <button
                        type="button"
                        className="admin-page-btn"
                        disabled={paginaSegura >= totalPaginas}
                        onClick={() =>
                          setPagina((p) => Math.min(totalPaginas, p + 1))
                        }
                      >
                        Próxima ›
                      </button>
                    </nav>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
