import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";

import Btn from "../../components/Btn.jsx";
import { useToast } from "../../components/ToastProvider.jsx";
import {
  alterarStatusUsuario,
  listarUsuarios,
  redefinirSenhaUsuario,
} from "../../services/autenticacao.js";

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
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState("");

  const [perfilFiltro, setPerfilFiltro] = useState("TODOS");
  const [statusFiltro, setStatusFiltro] = useState("TODOS");
  const [busca, setBusca] = useState("");

  const [busyId, setBusyId] = useState(null);
  const [resetUserId, setResetUserId] = useState(null);
  const [novaSenha, setNovaSenha] = useState("");

  const carregarLista = useCallback(async () => {
    setLoading(true);
    setErro("");
    try {
      const dados = await listarUsuarios();
      setUsuarios(Array.isArray(dados) ? dados : []);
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

          {/* RESUMO POR PERFIL */}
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

          {/* FILTROS POR PERFIL, STATUS E BUSCA */}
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
              {usuariosFiltrados.map((u) => {
                const isResetting = resetUserId === u.id;
                return (
                  <tr key={u.id}>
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
                          <button
                            type="button"
                            className="btn btn-sm btn-outline"
                            onClick={() => {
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
                        </div>
                      )}
                    </td>
                  </tr>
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
      </section>
    </div>
  );
}
