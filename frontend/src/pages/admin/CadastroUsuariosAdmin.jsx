import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";

import Btn from "../../components/Btn.jsx";
import { useToast } from "../../components/ToastProvider.jsx";
import { cadastrarUsuario } from "../../services/autenticacao.js";
import {
  criarEspecialidade,
  criarProfissional,
  listarEspecialidades,
} from "../../services/profissionaisApi.js";
import { API_URL } from "../../config/env.js";
import { garantirSessaoValida, obterToken } from "../../utils/auth.js";

const PERFIS_CADASTRO = [
  {
    id: "PROFISSIONAL",
    label: "Médico / Profissional",
    shortLabel: "Médico",
    description:
      "Cria o login e senha de acesso à Área Médica e registra o profissional na equipe clínica.",
    emailPlaceholder: "dr.nome@clinica.dev",
  },
  {
    id: "ATENDENTE",
    label: "Atendente / Recepção",
    shortLabel: "Atendente",
    description:
      "Cria o login e senha de acesso à Central de Recepção para marcação de consultas e triagem.",
    emailPlaceholder: "recepcao.nome@clinica.dev",
  },
  {
    id: "PACIENTE",
    label: "Paciente",
    shortLabel: "Paciente",
    description:
      "Cria o login e senha de acesso ao Portal do Paciente e vincula o prontuário cadastral.",
    emailPlaceholder: "paciente.nome@clinica.dev",
  },
];

function mascaraCpf(valor = "") {
  return valor
    .replace(/\D/g, "")
    .slice(0, 11)
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d{1,2})$/, "$1-$2");
}

function mascaraTelefone(valor = "") {
  const n = valor.replace(/\D/g, "").slice(0, 11);
  return n.length > 10
    ? n.replace(/(\d{2})(\d{5})(\d{4})/, "($1) $2-$3")
    : n.replace(/(\d{2})(\d{4})(\d{0,4})/, "($1) $2-$3");
}

function gerarSenhaSugerida(perfil) {
  const prefixo =
    perfil === "PROFISSIONAL"
      ? "med"
      : perfil === "ATENDENTE"
        ? "rec"
        : "pac";
  const sufixo = Math.floor(1000 + Math.random() * 9000);
  return `${prefixo}${sufixo}#!`;
}

const initialForm = {
  nome: "",
  email: "",
  cpf: "",
  senha: "",
  confirmarSenha: "",
  documento_registro: "",
  especialidade_ids: [],
  data_nascimento: "",
  telefone_principal: "",
};

export default function CadastroUsuariosAdmin() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { showToast } = useToast();

  const perfilUrl = searchParams.get("perfil");
  const [perfilAtivo, setPerfilAtivo] = useState(
    PERFIS_CADASTRO.some((p) => p.id === perfilUrl) ? perfilUrl : "PROFISSIONAL"
  );

  const [form, setForm] = useState(initialForm);
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [especialidades, setEspecialidades] = useState([]);
  const [novaEspecialidade, setNovaEspecialidade] = useState("");
  const [criandoEsp, setCriandoEsp] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [usuarioCriado, setUsuarioCriado] = useState(null);

  useEffect(() => {
    listarEspecialidades()
      .then((lista) => {
        if (Array.isArray(lista)) setEspecialidades(lista);
      })
      .catch(() => {});
  }, []);

  const infoPerfil =
    PERFIS_CADASTRO.find((p) => p.id === perfilAtivo) || PERFIS_CADASTRO[0];

  function selecionarPerfil(novoPerfil) {
    setPerfilAtivo(novoPerfil);
    setSearchParams({ perfil: novoPerfil });
    setErro("");
    setUsuarioCriado(null);
  }

  function handleGerarSenha() {
    const nova = gerarSenhaSugerida(perfilAtivo);
    setForm((curr) => ({
      ...curr,
      senha: nova,
      confirmarSenha: nova,
    }));
    setMostrarSenha(true);
  }

  function toggleEspecialidadeCadastro(id) {
    setForm((curr) => {
      const atuais = Array.isArray(curr.especialidade_ids)
        ? curr.especialidade_ids
        : [];
      return {
        ...curr,
        especialidade_ids: atuais.includes(id)
          ? atuais.filter((item) => item !== id)
          : [...atuais, id],
      };
    });
  }

  async function handleCriarEspecialidadeRapida() {
    const limpo = novaEspecialidade.trim();
    if (!limpo || criandoEsp) return;
    setCriandoEsp(true);
    try {
      const criada = await criarEspecialidade(limpo);
      setEspecialidades((atuais) =>
        [...atuais, criada].sort((a, b) =>
          a.nome.localeCompare(b.nome, "pt-BR")
        )
      );
      setForm((curr) => ({
        ...curr,
        especialidade_ids: (curr.especialidade_ids || []).includes(criada.id)
          ? curr.especialidade_ids
          : [...(curr.especialidade_ids || []), criada.id],
      }));
      setNovaEspecialidade("");
      showToast(`Especialidade "${criada.nome}" criada.`);
    } catch (err) {
      showToast(err.message || "Erro ao criar especialidade.");
    } finally {
      setCriandoEsp(false);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (salvando) return;
    setErro("");
    setUsuarioCriado(null);

    const nomeLimpo = form.nome.trim();
    const emailLimpo = form.email.trim().toLowerCase();
    const cpfDigitos = form.cpf.replace(/\D/g, "");

    if (nomeLimpo.length < 2) {
      setErro("Informe o nome completo do usuário.");
      return;
    }

    if (!emailLimpo) {
      setErro("Informe o e-mail que será utilizado no login.");
      return;
    }

    if (form.senha.length < 6) {
      setErro("A senha deve ter pelo menos 6 caracteres.");
      return;
    }

    if (form.senha !== form.confirmarSenha) {
      setErro("A confirmação de senha não confere com a senha digitada.");
      return;
    }

    if (cpfDigitos && cpfDigitos.length !== 11) {
      setErro("O CPF informado deve conter exatamente 11 dígitos.");
      return;
    }

    if (
      perfilAtivo === "PROFISSIONAL" &&
      !form.documento_registro.trim()
    ) {
      setErro("Informe o registro profissional (ex.: CRM-123456, CRFa-12345, CRP-12345).");
      return;
    }

    setSalvando(true);
    try {
      // 1. Cria a conta de login e senha no auth-service
      const contaCriada = await cadastrarUsuario({
        nome: nomeLimpo,
        email: emailLimpo,
        senha: form.senha,
        perfil: perfilAtivo,
        ...(cpfDigitos.length === 11 ? { cpf: cpfDigitos } : {}),
      });

      // 2. Se for Médico (PROFISSIONAL), registra também no ms-profissionais
      if (perfilAtivo === "PROFISSIONAL") {
        const espIds = Array.isArray(form.especialidade_ids)
          ? form.especialidade_ids.map(Number).filter(Boolean)
          : [];
        const docInformado = form.documento_registro.trim();
        try {
          await criarProfissional({
            nome: nomeLimpo,
            email_contato: emailLimpo,
            documento_registro: docInformado,
            usuario_id: String(contaCriada.id),
            ativo: true,
            especialidade_ids: espIds,
          });
        } catch {
          const sufixo = String(contaCriada.id || "")
            .replace(/[^a-zA-Z0-9]/g, "")
            .slice(0, 4)
            .toUpperCase();
          try {
            await criarProfissional({
              nome: nomeLimpo,
              email_contato: emailLimpo,
              documento_registro: `${docInformado}-${sufixo || "NOVO"}`,
              usuario_id: String(contaCriada.id),
              ativo: true,
              especialidade_ids: espIds,
            });
          } catch {
            showToast(
              "Login criado; vincule o registro clínico na aba Profissionais."
            );
          }
        }
      }

      // 3. Se for Paciente (PACIENTE) e tiver CPF + Nascimento + Telefone, vincula no pacientes-service
      if (
        perfilAtivo === "PACIENTE" &&
        cpfDigitos.length === 11 &&
        form.data_nascimento &&
        form.telefone_principal.trim()
      ) {
        try {
          const token = obterToken() || (await garantirSessaoValida());
          await fetch(`${API_URL}/api/v1/pacientes`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            body: JSON.stringify({
              nome_completo: nomeLimpo,
              cpf: cpfDigitos,
              data_nascimento: form.data_nascimento,
              sexo: "NAO_INFORMAR",
              telefone_principal: form.telefone_principal.trim(),
              email: emailLimpo,
              user_account_id: String(contaCriada.id),
            }),
          });
        } catch {
          /* Conta de login já foi criada com sucesso no auth-service */
        }
      }

      setUsuarioCriado({
        ...contaCriada,
        senhaCriada: form.senha,
      });
      setForm(initialForm);
      showToast(
        `${infoPerfil.shortLabel} "${nomeLimpo}" cadastrado com sucesso!`
      );
    } catch (err) {
      setErro(
        err.message || "Não foi possível concluir o cadastro do usuário."
      );
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="page-stack">
      <section className="card">
        <header className="doctor-schedule-board-header">
          <div className="doctor-schedule-title-row">
            <div>
              <h2 className="card-title">Cadastrar Novo Usuário</h2>
            </div>

            <div className="doctor-board-header-right">
              <Btn
                variant="outline"
                size="sm"
                onClick={() => navigate("/admin/usuarios")}
              >
                Ver Lista de Usuários →
              </Btn>
            </div>
          </div>

          {/* ABAS DE SELEÇÃO DO PERFIL A SER CADASTRADO (MÉDICO | ATENDENTE | PACIENTE) */}
          <div className="admin-user-role-tabs" role="tablist">
            {PERFIS_CADASTRO.map((item) => {
              const ativo = perfilAtivo === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={ativo}
                  className={`history-mode-tab ${
                    ativo ? "history-mode-tab-active" : ""
                  }`}
                  onClick={() => selecionarPerfil(item.id)}
                >
                  <div className="history-mode-tab-title">
                    <span>＋ Cadastrar {item.shortLabel}</span>
                    {ativo && (
                      <span className="history-mode-tab-badge">Selecionado</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </header>

        {erro && (
          <div className="doctor-expired-alert" role="alert">
            <div className="doctor-expired-alert-content">
              <span className="doctor-expired-alert-icon" aria-hidden="true">
                ⚠
              </span>
              <div>
                <strong>Não foi possível cadastrar o usuário</strong>
                <p>{erro}</p>
              </div>
            </div>
            <button
              type="button"
              className="doctor-expired-alert-close"
              onClick={() => setErro("")}
            >
              ✕
            </button>
          </div>
        )}

        {usuarioCriado && (
          <div className="admin-user-created-banner" role="status">
            <div className="admin-user-created-info">
              <strong>
                ✓ Conta de {infoPerfil.shortLabel} criada com sucesso!
              </strong>
              <p>
                Nome: <strong>{usuarioCriado.nome}</strong> · Login:{" "}
                <code>{usuarioCriado.email}</code> · Senha definida:{" "}
                <code>{usuarioCriado.senhaCriada}</code>
              </p>
            </div>
            <Btn
              variant="outline"
              size="sm"
              onClick={() => navigate("/admin/usuarios")}
            >
              Abrir Lista de Usuários →
            </Btn>
          </div>
        )}

        <form className="patient-structured-form" onSubmit={handleSubmit}>
          {/* SEÇÃO 1: CREDENCIAIS DE LOGIN E SENHA */}
          <div className="patient-form-section">
            <div className="patient-form-section-title">
              <span className="patient-section-num">1</span>
              <strong>
                Credenciais de acesso ({infoPerfil.label})
              </strong>
            </div>

            <div className="patient-grid patient-grid-personal">
              <label className="patient-field patient-span-2">
                <span>
                  Nome completo <abbr title="Obrigatório">*</abbr>
                </span>
                <input
                  required
                  minLength={2}
                  placeholder={`Nome completo do ${infoPerfil.shortLabel.toLowerCase()}`}
                  value={form.nome}
                  onChange={(e) => setForm({ ...form, nome: e.target.value })}
                />
              </label>

              <label className="patient-field">
                <span>
                  E-mail de login <abbr title="Obrigatório">*</abbr>
                </span>
                <input
                  required
                  type="email"
                  autoComplete="off"
                  placeholder={infoPerfil.emailPlaceholder}
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </label>

              <label className="patient-field">
                <span>CPF (opcional para login)</span>
                <input
                  inputMode="numeric"
                  placeholder="000.000.000-00"
                  value={form.cpf}
                  onChange={(e) =>
                    setForm({ ...form, cpf: mascaraCpf(e.target.value) })
                  }
                />
              </label>

              <div className="patient-field patient-span-2">
                <div className="admin-password-label-row">
                  <span>
                    Criar senha de acesso <abbr title="Obrigatório">*</abbr>
                  </span>
                  <button
                    type="button"
                    className="admin-password-gen-btn"
                    onClick={handleGerarSenha}
                  >
                    ⚡ Gerar senha
                  </button>
                </div>
                <div className="admin-password-input-wrap">
                  <input
                    required
                    minLength={6}
                    type={mostrarSenha ? "text" : "password"}
                    autoComplete="new-password"
                    placeholder="Mínimo de 6 caracteres"
                    value={form.senha}
                    onChange={(e) =>
                      setForm({ ...form, senha: e.target.value })
                    }
                  />
                  <button
                    type="button"
                    className="admin-password-toggle-btn"
                    onClick={() => setMostrarSenha((v) => !v)}
                  >
                    {mostrarSenha ? "Ocultar" : "Mostrar"}
                  </button>
                </div>
              </div>

              <label className="patient-field patient-span-2">
                <span>
                  Confirmar senha <abbr title="Obrigatório">*</abbr>
                </span>
                <input
                  required
                  minLength={6}
                  type={mostrarSenha ? "text" : "password"}
                  autoComplete="new-password"
                  placeholder="Repita a senha criada"
                  value={form.confirmarSenha}
                  onChange={(e) =>
                    setForm({ ...form, confirmarSenha: e.target.value })
                  }
                />
              </label>
            </div>
          </div>

          {/* SEÇÃO 2 (CONDICIONAL): DADOS DO MÉDICO */}
          {perfilAtivo === "PROFISSIONAL" && (
            <div className="patient-form-section">
              <div className="patient-form-section-title">
                <span className="patient-section-num">2</span>
                <strong>Dados clínicos do Profissional</strong>
              </div>

              <div className="patient-grid patient-grid-contact">
                <label className="patient-field">
                  <span>
                    Registro profissional (CRM / CRFa){" "}
                    <abbr title="Obrigatório">*</abbr>
                  </span>
                  <input
                    required
                    placeholder="Ex.: CRM-123456 ou CRFa 2-12345"
                    value={form.documento_registro}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        documento_registro: e.target.value,
                      })
                    }
                  />
                </label>

                <div className="patient-field patient-span-2">
                  <span>
                    Especialidades ({(form.especialidade_ids || []).length})
                  </span>
                  {especialidades.length > 0 && (
                    <div
                      className="chip-selector"
                      role="group"
                      aria-label="Selecionar especialidades do médico"
                    >
                      {especialidades.map((esp) => {
                        const marcada = (form.especialidade_ids || []).includes(
                          esp.id
                        );
                        return (
                          <button
                            key={esp.id}
                            type="button"
                            aria-pressed={marcada}
                            onClick={() => toggleEspecialidadeCadastro(esp.id)}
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
                  )}

                  <div className="admin-quick-specialty-row">
                    <input
                      type="text"
                      className="form-input"
                      placeholder="Nova especialidade..."
                      maxLength={100}
                      value={novaEspecialidade}
                      onChange={(e) => setNovaEspecialidade(e.target.value)}
                    />
                    <button
                      type="button"
                      className="btn btn-sm btn-outline"
                      disabled={criandoEsp || !novaEspecialidade.trim()}
                      onClick={handleCriarEspecialidadeRapida}
                    >
                      + Criar
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SEÇÃO 2 (CONDICIONAL): DADOS COMPLEMENTARES DO PACIENTE */}
          {perfilAtivo === "PACIENTE" && (
            <div className="patient-form-section">
              <div className="patient-form-section-title">
                <span className="patient-section-num">2</span>
                <strong>Dados de contato do Paciente (opcional)</strong>
              </div>

              <div className="patient-grid patient-grid-contact">
                <label className="patient-field">
                  <span>Data de nascimento</span>
                  <input
                    type="date"
                    value={form.data_nascimento}
                    onChange={(e) =>
                      setForm({ ...form, data_nascimento: e.target.value })
                    }
                  />
                </label>

                <label className="patient-field">
                  <span>Telefone principal</span>
                  <input
                    inputMode="tel"
                    placeholder="(00) 00000-0000"
                    value={form.telefone_principal}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        telefone_principal: mascaraTelefone(e.target.value),
                      })
                    }
                  />
                </label>
              </div>
            </div>
          )}

          <div className="patient-form-footer">
            <span className="patient-required-hint">
              O usuário já poderá entrar no login com o e-mail e a senha
              definidos acima.
            </span>

            <div className="patient-form-buttons">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setForm(initialForm);
                  setErro("");
                }}
              >
                Limpar campos
              </button>

              <button
                type="submit"
                className="btn btn-primary"
                disabled={salvando}
              >
                {salvando
                  ? "Cadastrando..."
                  : `＋ Cadastrar ${infoPerfil.shortLabel}`}
              </button>
            </div>
          </div>
        </form>
      </section>
    </div>
  );
}
