import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";

import Btn from "../../components/Btn.jsx";
import { useToast } from "../../components/ToastProvider.jsx";
import {
  alterarStatusUsuario,
  excluirUsuario,
  listarUsuarios,
  redefinirSenhaUsuario,
} from "../../services/autenticacao.js";
import {
  criarEspecialidade,
  definirEspecialidadesProfissional,
  listarEspecialidades,
  listarProfissionais,
  sincronizarUsuariosProfissionais,
} from "../../services/profissionaisApi.js";

const FILTROS_PERFIL = [
  { id: "TODOS", label: "Todos" },
  { id: "PROFISSIONAL", label: "Médicos" },
  { id: "ATENDENTE", label: "Atendentes" },
  { id: "PACIENTE", label: "Pacientes" },
  { id: "ADMIN", label: "Administradores" },
];

const LABEL_PERFIL = {
  PROFISSIONAL: "Médico",
  ATENDENTE: "Atendente",
  PACIENTE: "Paciente",
  ADMIN: "Admin",
};

function obterIniciais(nome = "") {
  const partes = String(nome || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (partes.length === 0) return "US";
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return `${partes[0][0]}${partes[partes.length - 1][0]}`.toUpperCase();
}

function formatarCpf(cpf = "") {
  const digitos = String(cpf || "").replace(/\D/g, "");
  if (digitos.length !== 11) return "—";
  return digitos.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
}

function formatarData(valor) {
  if (!valor) return "—";
  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

export default function ListaUsuariosAdmin() {
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [usuarios, setUsuarios] = useState([]);
  const [profissionais, setProfissionais] = useState([]);
  const [especialidades, setEspecialidades] = useState([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState("");

  const [perfilFiltro, setPerfilFiltro] = useState("TODOS");
  const [statusFiltro, setStatusFiltro] = useState("TODOS");
  const [busca, setBusca] = useState("");
  const [paginaAtual, setPaginaAtual] = useState(1);

  const ITENS_POR_PAGINA = 10;

  const [busyId, setBusyId] = useState(null);
  const [resetUserId, setResetUserId] = useState(null);
  const [novaSenha, setNovaSenha] = useState("");

  // Edição inline de especialidades dos médicos
  const [espUserId, setEspUserId] = useState(null);
  const [espSelecionadas, setEspSelecionadas] = useState([]);
  const [novaEspNome, setNovaEspNome] = useState("");
  const [criandoEsp, setCriandoEsp] = useState(false);

  const carregarLista = useCallback(async () => {
    setLoading(true);
    setErro("");
    try {
      const [dadosUsuarios, dadosProfs, dadosEsps] = await Promise.all([
        listarUsuarios(),
        listarProfissionais({ limit: 200 }).catch(() => []),
        listarEspecialidades().catch(() => []),
      ]);
      const listaUsuarios = Array.isArray(dadosUsuarios) ? dadosUsuarios : [];
      const profsSincronizados = await sincronizarUsuariosProfissionais(
        listaUsuarios,
        dadosProfs
      ).catch(() => dadosProfs);

      setUsuarios(listaUsuarios);
      setProfissionais(
        Array.isArray(profsSincronizados) ? profsSincronizados : []
      );
      setEspecialidades(Array.isArray(dadosEsps) ? dadosEsps : []);
    } catch (err) {
      setErro(
        err.message || "Não foi possível carregar os usuários cadastrados."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    carregarLista();
  }, [carregarLista]);

  const mapaProfPorUsuarioId = useMemo(() => {
    const mapa = new Map();
    for (const u of usuarios) {
      if (u.perfil !== "PROFISSIONAL") continue;
      const uid = String(u.id || "").trim();
      const uemail = String(u.email || "").trim().toLowerCase();
      const unome = String(u.nome || "").trim().toLowerCase();

      const prof = profissionais.find(
        (p) =>
          (uid && String(p.usuario_id || "").trim() === uid) ||
          (uemail &&
            String(p.email_contato || "").trim().toLowerCase() === uemail) ||
          (unome && String(p.nome || "").trim().toLowerCase() === unome)
      );
      if (prof) {
        mapa.set(u.id, prof);
      }
    }
    return mapa;
  }, [usuarios, profissionais]);

  const contadores = useMemo(() => {
    const counts = {
      TOTAL: usuarios.length,
      PROFISSIONAL: 0,
      ATENDENTE: 0,
      PACIENTE: 0,
      ADMIN: 0,
    };
    for (const u of usuarios) {
      if (counts[u.perfil] !== undefined) {
        counts[u.perfil] += 1;
      }
    }
    return counts;
  }, [usuarios]);

  const usuariosFiltrados = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    const digitos = busca.replace(/\D/g, "");

    return usuarios.filter((u) => {
      const matchesPerfil =
        perfilFiltro === "TODOS" || u.perfil === perfilFiltro;
      const matchesStatus =
        statusFiltro === "TODOS" || u.status === statusFiltro;
      const matchesBusca =
        !termo ||
        String(u.nome || "")
          .toLowerCase()
          .includes(termo) ||
        String(u.email || "")
          .toLowerCase()
          .includes(termo) ||
        (digitos && String(u.cpf || "").includes(digitos));

      return matchesPerfil && matchesStatus && matchesBusca;
    });
  }, [usuarios, perfilFiltro, statusFiltro, busca]);

  useEffect(() => {
    setPaginaAtual(1);
  }, [perfilFiltro, statusFiltro, busca]);

  const totalPaginas = Math.max(
    1,
    Math.ceil(usuariosFiltrados.length / ITENS_POR_PAGINA)
  );
  const paginaSegura = Math.min(paginaAtual, totalPaginas);

  const usuariosPaginados = useMemo(() => {
    const inicio = (paginaSegura - 1) * ITENS_POR_PAGINA;
    return usuariosFiltrados.slice(inicio, inicio + ITENS_POR_PAGINA);
  }, [usuariosFiltrados, paginaSegura]);

  const paginasVisiveis = useMemo(() => {
    if (totalPaginas <= 7) {
      return Array.from({ length: totalPaginas }, (_, i) => i + 1);
    }
    const lista = [1];
    const ini = Math.max(2, paginaSegura - 1);
    const fim = Math.min(totalPaginas - 1, paginaSegura + 1);
    if (ini > 2) lista.push("...");
    for (let p = ini; p <= fim; p += 1) lista.push(p);
    if (fim < totalPaginas - 1) lista.push("...");
    lista.push(totalPaginas);
    return lista;
  }, [totalPaginas, paginaSegura]);

  async function handleAlternarStatus(usuario) {
    const novoStatus = usuario.status === "ATIVO" ? "INATIVO" : "ATIVO";
    setBusyId(usuario.id);
    try {
      const atualizado = await alterarStatusUsuario(usuario.id, novoStatus);
      setUsuarios((atuais) =>
        atuais.map((item) => (item.id === usuario.id ? atualizado : item))
      );
      showToast(
        `Conta de ${usuario.nome} marcada como ${novoStatus.toLowerCase()}.`
      );
    } catch (err) {
      showToast(err.message || "Erro ao alterar situação do usuário.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleExcluir(usuario) {
    if (
      !window.confirm(
        `Excluir definitivamente a conta de ${usuario.nome}? Esta ação não pode ser desfeita.`
      )
    ) {
      return;
    }
    setBusyId(usuario.id);
    try {
      await excluirUsuario(usuario.id);
      setUsuarios((atuais) => atuais.filter((item) => item.id !== usuario.id));
      showToast(`Conta de ${usuario.nome} excluída definitivamente.`);
    } catch (err) {
      showToast(err.message || "Erro ao excluir usuário.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleSalvarNovaSenha(usuario) {
    if (novaSenha.length < 6) {
      showToast("A nova senha deve ter pelo menos 6 caracteres.");
      return;
    }
    setBusyId(usuario.id);
    try {
      await redefinirSenhaUsuario(usuario.id, novaSenha);
      setResetUserId(null);
      setNovaSenha("");
      showToast(`Nova senha definida para ${usuario.nome}!`);
    } catch (err) {
      showToast(err.message || "Erro ao redefinir a senha.");
    } finally {
      setBusyId(null);
    }
  }

  function abrirEditorEspecialidades(usuario) {
    if (espUserId === usuario.id) {
      setEspUserId(null);
      return;
    }
    const prof = mapaProfPorUsuarioId.get(usuario.id);
    setResetUserId(null);
    setEspUserId(usuario.id);
    setEspSelecionadas((prof?.especialidades || []).map((e) => e.id));
    setNovaEspNome("");
  }

  function toggleEspecialidade(id) {
    setEspSelecionadas((atuais) =>
      atuais.includes(id)
        ? atuais.filter((item) => item !== id)
        : [...atuais, id]
    );
  }

  async function handleCriarNovaEspecialidade() {
    const limpo = novaEspNome.trim();
    if (!limpo || criandoEsp) return;
    setCriandoEsp(true);
    try {
      const criada = await criarEspecialidade(limpo);
      setEspecialidades((atuais) =>
        [...atuais, criada].sort((a, b) =>
          a.nome.localeCompare(b.nome, "pt-BR")
        )
      );
      setEspSelecionadas((atuais) =>
        atuais.includes(criada.id) ? atuais : [...atuais, criada.id]
      );
      setNovaEspNome("");
      showToast(`Especialidade "${criada.nome}" criada.`);
    } catch (err) {
      showToast(err.message || "Erro ao criar especialidade.");
    } finally {
      setCriandoEsp(false);
    }
  }

  async function handleSalvarEspecialidades(usuario) {
    setBusyId(usuario.id);
    try {
      let prof = mapaProfPorUsuarioId.get(usuario.id);
      if (!prof) {
        const atualizados = await sincronizarUsuariosProfissionais([usuario]);
        setProfissionais(atualizados);
        prof = atualizados.find(
          (p) =>
            String(p.usuario_id || "") === String(usuario.id) ||
            String(p.email_contato || "").toLowerCase() ===
              String(usuario.email || "").toLowerCase()
        );
      }
      if (!prof) {
        throw new Error(
          "Não foi possível localizar o registro clínico do médico."
        );
      }

      const atualizado = await definirEspecialidadesProfissional(
        prof,
        espSelecionadas
      );
      setProfissionais((atuais) =>
        atuais.map((p) =>
          p.id === prof.id
            ? { ...p, especialidades: atualizado.especialidades || [] }
            : p
        )
      );
      setEspUserId(null);
      showToast(`Especialidades de ${usuario.nome} salvas!`);
    } catch (err) {
      showToast(err.message || "Erro ao atualizar especialidades.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="page-stack">
      <section className="card">
        <header className="doctor-schedule-board-header">
          <div className="doctor-schedule-title-row">
            <div className="records-directory-title-group">
              <h2 className="card-title">Usuários Cadastrados</h2>
              <span className="records-count-badge">
                {usuariosFiltrados.length} de {contadores.TOTAL} usuário(s)
              </span>
            </div>

            <div className="doctor-board-header-right">
              <Btn
                variant="primary"
                size="sm"
                onClick={() => navigate("/admin/cadastro")}
              >
                ＋ Novo Usuário
              </Btn>
            </div>
          </div>

          <div className="history-kpi-bar">
            <span className="calendar-summary-chip calendar-summary-chip-confirmed">
              Médicos: {contadores.PROFISSIONAL}
            </span>
            <span className="calendar-summary-chip calendar-summary-chip-completed">
              Atendentes: {contadores.ATENDENTE}
            </span>
            <span className="calendar-summary-chip calendar-summary-chip-noshow">
              Pacientes: {contadores.PACIENTE}
            </span>
            <span className="calendar-summary-chip">
              Administradores: {contadores.ADMIN}
            </span>
          </div>

          <div className="doctor-schedule-controls">
            <div
              className="records-specialty-pills"
              role="group"
              aria-label="Filtrar por perfil de usuário"
            >
              {FILTROS_PERFIL.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`records-filter-pill ${
                    perfilFiltro === item.id ? "records-filter-pill-active" : ""
                  }`}
                  onClick={() => setPerfilFiltro(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="history-filters-right">
              <select
                className="form-input patient-status-select"
                aria-label="Filtrar por status da conta"
                value={statusFiltro}
                onChange={(e) => setStatusFiltro(e.target.value)}
              >
                <option value="TODOS">Todos os status</option>
                <option value="ATIVO">Apenas ativos</option>
                <option value="INATIVO">Apenas inativos</option>
              </select>

              <label className="search-field doctor-schedule-search">
                <span className="search-symbol" aria-hidden="true">
                  ⌕
                </span>
                <input
                  type="search"
                  aria-label="Buscar usuário por nome, e-mail ou CPF"
                  placeholder="Buscar por nome, e-mail ou CPF..."
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                />
              </label>
            </div>
          </div>
        </header>

        {erro && (
          <div className="doctor-expired-alert" role="alert">
            <div className="doctor-expired-alert-content">
              <span className="doctor-expired-alert-icon" aria-hidden="true">
                ⚠
              </span>
              <div>
                <strong>Erro ao carregar lista de usuários</strong>
                <p>{erro}</p>
              </div>
            </div>
            <Btn variant="secondary" size="sm" onClick={carregarLista}>
              Tentar novamente
            </Btn>
          </div>
        )}

        <div className="patient-table-wrap">
          <table className="patient-table">
            <thead>
              <tr>
                <th>Usuário</th>
                <th>E-mail de login</th>
                <th>Perfil</th>
                <th>CPF</th>
                <th>Cadastro</th>
                <th>Situação</th>
                <th className="patient-col-actions">Ações</th>
              </tr>
            </thead>
            <tbody>
              {usuariosPaginados.map((u) => {
                const isResetting = resetUserId === u.id;
                const isEditingEsp = espUserId === u.id;
                const profVinculado =
                  u.perfil === "PROFISSIONAL"
                    ? mapaProfPorUsuarioId.get(u.id)
                    : null;
                const espsMedico = profVinculado?.especialidades || [];

                return (
                  <Fragment key={u.id}>
                    <tr>
                      <td>
                        <div className="patient-table-name-cell">
                          <span
                            className="patient-mini-avatar doctor-uniform-avatar"
                            aria-hidden="true"
                          >
                            {obterIniciais(u.nome)}
                          </span>
                          <div>
                            <strong>{u.nome}</strong>
                            {u.perfil === "PROFISSIONAL" && (
                              <div className="admin-user-specialty-tags">
                                {espsMedico.length > 0 ? (
                                  espsMedico.map((esp) => (
                                    <span
                                      key={esp.id}
                                      className="specialty-tag"
                                    >
                                      {esp.nome}
                                    </span>
                                  ))
                                ) : (
                                  <small className="text-muted">
                                    Sem especialidade
                                  </small>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className="patient-mono-pill">{u.email}</span>
                      </td>
                      <td>
                        <span className="patient-record-badge">
                          {LABEL_PERFIL[u.perfil] || u.perfil}
                        </span>
                      </td>
                      <td>{formatarCpf(u.cpf)}</td>
                      <td>{formatarData(u.criado_em)}</td>
                      <td>
                        <span
                          className={`status-pill ${
                            u.status === "ATIVO"
                              ? "status-confirmed"
                              : "status-cancelled"
                          }`}
                        >
                          {u.status === "ATIVO" ? "Ativo" : "Inativo"}
                        </span>
                      </td>
                      <td className="patient-col-actions">
                        {isResetting ? (
                          <div className="admin-inline-password-box">
                            <input
                              type="text"
                              className="form-input admin-inline-password-input"
                              placeholder="Nova senha (mín. 6)"
                              value={novaSenha}
                              onChange={(e) => setNovaSenha(e.target.value)}
                            />
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              disabled={busyId === u.id}
                              onClick={() => handleSalvarNovaSenha(u)}
                            >
                              Salvar
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm btn-secondary"
                              onClick={() => {
                                setResetUserId(null);
                                setNovaSenha("");
                              }}
                            >
                              Cancelar
                            </button>
                          </div>
                        ) : (
                          <div className="patient-row-actions">
                            {u.perfil === "PROFISSIONAL" && (
                              <button
                                type="button"
                                className={`btn btn-sm ${
                                  isEditingEsp ? "btn-primary" : "btn-outline"
                                }`}
                                onClick={() => abrirEditorEspecialidades(u)}
                              >
                                ✦ Especialidades
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn btn-sm btn-outline"
                              onClick={() => {
                                setEspUserId(null);
                                setResetUserId(u.id);
                                setNovaSenha("");
                              }}
                            >
                              🔑 Definir senha
                            </button>
                            <button
                              type="button"
                              className={`btn btn-sm ${
                                u.status === "ATIVO"
                                  ? "btn-danger"
                                  : "btn-secondary"
                              }`}
                              disabled={busyId === u.id}
                              onClick={() => handleAlternarStatus(u)}
                            >
                              {u.status === "ATIVO" ? "Inativar" : "Reativar"}
                            </button>
                            {u.perfil !== "ADMIN" && (
                              <button
                                type="button"
                                className="btn btn-sm btn-danger"
                                disabled={busyId === u.id}
                                onClick={() => handleExcluir(u)}
                              >
                                Excluir
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>

                    {isEditingEsp && u.perfil === "PROFISSIONAL" && (
                      <tr className="admin-specialty-table-row">
                        <td colSpan="7">
                          <div className="admin-inline-specialties-panel">
                            <div className="admin-inline-specialties-header">
                              <strong>
                                Especialidades de {u.nome} (
                                {espSelecionadas.length} selecionada
                                {espSelecionadas.length === 1 ? "" : "s"})
                              </strong>
                              <div className="admin-inline-specialties-actions">
                                <button
                                  type="button"
                                  className="btn btn-sm btn-primary"
                                  disabled={busyId === u.id}
                                  onClick={() => handleSalvarEspecialidades(u)}
                                >
                                  {busyId === u.id
                                    ? "Salvando..."
                                    : "Salvar especialidades"}
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-sm btn-secondary"
                                  onClick={() => setEspUserId(null)}
                                >
                                  Cancelar
                                </button>
                              </div>
                            </div>

                            <div className="chip-selector">
                              {especialidades.map((esp) => {
                                const marcada = espSelecionadas.includes(
                                  esp.id
                                );
                                return (
                                  <button
                                    key={esp.id}
                                    type="button"
                                    aria-pressed={marcada}
                                    onClick={() => toggleEspecialidade(esp.id)}
                                    className={`chip-option ${
                                      marcada ? "chip-option-active" : ""
                                    }`}
                                  >
                                    <span>{marcada ? "✓" : "+"}</span>
                                    <span>{esp.nome}</span>
                                  </button>
                                );
                              })}
                            </div>

                            <div className="admin-quick-specialty-row">
                              <input
                                type="text"
                                className="form-input"
                                placeholder="Nova especialidade..."
                                maxLength={100}
                                value={novaEspNome}
                                onChange={(e) => setNovaEspNome(e.target.value)}
                              />
                              <button
                                type="button"
                                className="btn btn-sm btn-outline"
                                disabled={criandoEsp || !novaEspNome.trim()}
                                onClick={handleCriarNovaEspecialidade}
                              >
                                + Criar especialidade
                              </button>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}

              {!usuariosFiltrados.length && (
                <tr>
                  <td colSpan="7" className="patient-empty-cell">
                    {loading
                      ? "Carregando usuários..."
                      : "Nenhum usuário encontrado para os filtros selecionados."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {usuariosFiltrados.length > 0 && totalPaginas > 1 && (
          <div className="admin-users-pagination">
            <span className="admin-users-pagination-info">
              Exibindo{" "}
              <strong>
                {(paginaSegura - 1) * ITENS_POR_PAGINA + 1}–
                {Math.min(
                  paginaSegura * ITENS_POR_PAGINA,
                  usuariosFiltrados.length
                )}
              </strong>{" "}
              de <strong>{usuariosFiltrados.length}</strong> usuário(s)
            </span>

            <nav
              className="admin-users-pagination-nav"
              aria-label="Paginação da lista de usuários"
            >
              <button
                type="button"
                className="admin-page-btn"
                disabled={paginaSegura <= 1}
                onClick={() => setPaginaAtual((p) => Math.max(1, p - 1))}
              >
                ‹ Anterior
              </button>

              {paginasVisiveis.map((item, idx) =>
                item === "..." ? (
                  <span key={`sep-${idx}`} className="admin-page-ellipsis">
                    …
                  </span>
                ) : (
                  <button
                    key={item}
                    type="button"
                    aria-current={paginaSegura === item ? "page" : undefined}
                    className={`admin-page-num-btn ${
                      paginaSegura === item ? "admin-page-num-btn-active" : ""
                    }`}
                    onClick={() => setPaginaAtual(item)}
                  >
                    {item}
                  </button>
                )
              )}

              <button
                type="button"
                className="admin-page-btn"
                disabled={paginaSegura >= totalPaginas}
                onClick={() =>
                  setPaginaAtual((p) => Math.min(totalPaginas, p + 1))
                }
              >
                Próxima ›
              </button>
            </nav>
          </div>
        )}
      </section>
    </div>
  );
}
