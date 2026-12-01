import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import Btn from "../components/Btn.jsx";
import { ApiError } from "../utils/api.js";
import { rotaPorPerfil } from "../utils/auth.js";
import { ativarPrimeiroAcesso, entrar, sair } from "../services/autenticacao.js";

// As 4 opções de perfil de acesso da clínica: Médico, Atendente, Paciente e Admin.
// Quem decide o perfil real e as permissões é o servidor (claim "perfil" do token).
const ROLE_OPTIONS = [
  {
    id: "doctor",
    label: "Médico",
    title: "Área Médica",
    description: "Agenda do dia, consultas e prontuários eletrônicos.",
    placeholder: "profissional@clinica.dev",
    demoEmail: "profissional@clinica.dev",
    demoPass: "prof123",
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M4.8 2.3A.3.3 0 1 0 5 2H4a2 2 0 0 0-2 2v5a6 6 0 0 0 6 6v0a6 6 0 0 0 6-6V4a2 2 0 0 0-2-2h-1a.2.2 0 1 0 .3.3" />
        <path d="M8 15v1a6 6 0 0 0 6 6v0a6 6 0 0 0 6-6v-4" />
        <circle cx="20" cy="10" r="2" />
      </svg>
    ),
  },
  {
    id: "attendant",
    label: "Atendente",
    title: "Central de Recepção",
    description:
      "Agendamento de consultas, cadastro de pacientes, profissionais e especialidades.",
    placeholder: "atendente@clinica.dev",
    demoEmail: "atendente@clinica.dev",
    demoPass: "atende123",
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <rect x="3" y="4" width="18" height="18" rx="2" />
        <line x1="16" y1="2" x2="16" y2="6" />
        <line x1="8" y1="2" x2="8" y2="6" />
        <line x1="3" y1="10" x2="21" y2="10" />
        <path d="M8 14h.01" />
        <path d="M12 14h.01" />
        <path d="M16 14h.01" />
      </svg>
    ),
  },
  {
    id: "patient",
    label: "Paciente",
    title: "Portal do Paciente",
    description: "Acompanhamento do tratamento, exercícios diários e receitas.",
    placeholder: "paciente@clinica.dev",
    demoEmail: "paciente@clinica.dev",
    demoPass: "paciente123",
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
      </svg>
    ),
  },
  {
    id: "admin",
    label: "Admin",
    title: "Painel do Administrador",
    description:
      "Cadastro de médicos, atendentes e pacientes, criação de senhas e lista de usuários.",
    placeholder: "admin@clinica.dev",
    demoEmail: "admin@clinica.dev",
    demoPass: "admin123",
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10" />
        <path d="m9 12 2 2 4-4" />
      </svg>
    ),
  },
];

// Perfil devolvido pelo auth-service -> aba correspondente.
const ROLE_POR_PERFIL = {
  ADMIN: "admin",
  PROFISSIONAL: "doctor",
  ATENDENTE: "attendant",
  PACIENTE: "patient",
};

const NOME_PERFIL_LEGIVEL = {
  ADMIN: "Admin",
  PROFISSIONAL: "Médico",
  ATENDENTE: "Atendente",
  PACIENTE: "Paciente",
};

export default function Login() {
  const location = useLocation();
  const navigate = useNavigate();

  const [role, setRole] = useState(
    location.state?.requiredRole || "doctor"
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(location.state?.aviso || "");
  const [carregando, setCarregando] = useState(false);
  const [modoPrimeiroAcesso, setModoPrimeiroAcesso] = useState(false);
  const [cpfPrimeiroAcesso, setCpfPrimeiroAcesso] = useState("");
  const [confirmarSenha, setConfirmarSenha] = useState("");

  useEffect(() => {
    if (location.state?.requiredRole) {
      setRole(location.state.requiredRole);
    }
    if (location.state?.aviso) {
      setError(location.state.aviso);
    }
  }, [location.state]);

  const activeRole =
    ROLE_OPTIONS.find((option) => option.id === role) || ROLE_OPTIONS[0];

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");

    // 1. Fluxo de Primeiro Acesso (Ativação de conta pelo CPF)
    if (modoPrimeiroAcesso) {
      const cpfDigitos = cpfPrimeiroAcesso.replace(/\D/g, "");
      if (cpfDigitos.length !== 11) {
        setError("Informe os 11 dígitos do seu CPF cadastrado na recepção.");
        return;
      }
      if (!email.trim() || password.length < 6) {
        setError("Informe seu e-mail e crie uma senha com pelo menos 6 caracteres.");
        return;
      }
      if (password !== confirmarSenha) {
        setError("A confirmação de senha não confere.");
        return;
      }

      setCarregando(true);
      try {
        const sessao = await ativarPrimeiroAcesso({
          cpf: cpfDigitos,
          email,
          senha: password,
        });
        navigate(rotaPorPerfil(sessao.usuario?.perfil || "PACIENTE"));
      } catch (erro) {
        setError(
          erro instanceof ApiError
            ? erro.message
            : "Não foi possível ativar sua conta. Verifique seu CPF."
        );
      } finally {
        setCarregando(false);
      }
      return;
    }

    // 2. Fluxo de Login normal
    if (!email.trim() || !password) {
      setError("Preencha o e-mail e a senha para continuar.");
      return;
    }

    setCarregando(true);
    try {
      const sessao = await entrar(email, password);
      const perfil = sessao.usuario?.perfil;

      // A aba escolhida precisa corresponder ao perfil real da conta.
      if (ROLE_POR_PERFIL[perfil] !== role) {
        await sair();
        const nomeCorreto = NOME_PERFIL_LEGIVEL[perfil] || perfil || "desconhecido";
        setError(
          `Esta conta pertence ao perfil "${nomeCorreto}". Selecione a opção "${nomeCorreto}" acima e tente novamente.`
        );
        return;
      }

      navigate(rotaPorPerfil(perfil));
    } catch (erro) {
      setError(
        erro instanceof ApiError
          ? erro.message
          : "Falha inesperada no login. Tente novamente."
      );
    } finally {
      setCarregando(false);
    }
  }

  return (
    <main className="login-page">
      <section className="login-visual">
        <div className="login-brand">
          <span className="brand-symbol brand-symbol-light">C</span>

          <div>
            <strong>Clínica</strong>
            <small>Plataforma de gestão em saúde</small>
          </div>
        </div>

        <div className="login-visual-content">
          <span className="login-kicker">CUIDADO CONECTADO</span>

          <h1>Tecnologia a serviço de um cuidado mais humano.</h1>

          <p>
            Uma experiência integrada para profissionais de saúde, recepção,
            administração e pacientes, do agendamento ao acompanhamento
            terapêutico.
          </p>

          <div className="login-feature-list">
            <div>
              <span className="feature-check">✓</span>
              <span>Organização da rotina clínica e recepção</span>
            </div>

            <div>
              <span className="feature-check">✓</span>
              <span>Acompanhamento do tratamento</span>
            </div>

            <div>
              <span className="feature-check">✓</span>
              <span>Gestão de acessos e histórico centralizado</span>
            </div>
          </div>
        </div>

        <p className="login-visual-footer">
          Plataforma demonstrativa de gestão clínica.
        </p>
      </section>

      <section className="login-panel">
        <div className="login-form-wrapper">
          <div className="login-mobile-brand">
            <span className="brand-symbol">C</span>
            <strong>Clínica</strong>
          </div>

          <span className="eyebrow">SEJA BEM-VINDO</span>

          <h2 className="login-heading">Acesse sua conta</h2>

          <p className="login-subtitle">
            Escolha seu perfil de acesso e informe suas credenciais para entrar
            na plataforma.
          </p>

          <form
            className={`login-form ${
              role === "admin" ? "login-form-superadmin" : ""
            }`}
            onSubmit={handleSubmit}
          >
            <fieldset className="role-fieldset">
              <legend>Perfil de acesso</legend>

              {/* Seletor Segmentado com as 4 Opções (Médico | Atendente | Paciente | Admin) */}
              <div
                className="role-segmented role-segmented-4"
                role="tablist"
                aria-label="Selecione o perfil de acesso"
              >
                {ROLE_OPTIONS.map((option) => {
                  const isActive = role === option.id;
                  const isSuperAdmin = option.id === "admin";
                  return (
                    <button
                      key={option.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      className={`role-segment ${
                        isActive ? "role-segment-active" : ""
                      } ${
                        isActive && isSuperAdmin
                          ? "role-segment-active-superadmin"
                          : ""
                      }`}
                      onClick={() => {
                        setRole(option.id);
                        if (option.id !== "patient") {
                          setModoPrimeiroAcesso(false);
                        }
                        setError("");
                      }}
                    >
                      <span className="role-segment-icon">{option.icon}</span>
                      <span className="role-segment-label">{option.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Resumo Contextual do Perfil Selecionado */}
              <div
                className={`role-context-card ${
                  role === "admin" ? "role-context-card-superadmin" : ""
                }`}
                aria-live="polite"
              >
                <span className="role-context-icon">{activeRole.icon}</span>
                <div className="role-context-copy">
                  <strong>{activeRole.title}</strong>
                  <small>{activeRole.description}</small>
                </div>
                <span className="role-context-badge">{activeRole.label}</span>
              </div>
            </fieldset>

            {modoPrimeiroAcesso && (
              <>
                <label className="form-label" htmlFor="cpf-primeiro-acesso">
                  CPF cadastrado na recepção
                </label>
                <input
                  id="cpf-primeiro-acesso"
                  className="form-input"
                  inputMode="numeric"
                  placeholder="000.000.000-00"
                  value={cpfPrimeiroAcesso}
                  onChange={(e) =>
                    setCpfPrimeiroAcesso(
                      e.target.value
                        .replace(/\D/g, "")
                        .slice(0, 11)
                        .replace(/(\d{3})(\d)/, "$1.$2")
                        .replace(/(\d{3})(\d)/, "$1.$2")
                        .replace(/(\d{3})(\d{1,2})$/, "$1-$2")
                    )
                  }
                  required
                />
              </>
            )}

            <label className="form-label" htmlFor="email">
              E-mail
            </label>

            <input
              id="email"
              className="form-input"
              type="email"
              autoComplete="username"
              placeholder={activeRole.placeholder}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />

            <label className="form-label" htmlFor="password">
              Senha
            </label>

            <input
              id="password"
              className="form-input"
              type="password"
              autoComplete="current-password"
              placeholder="Digite sua senha"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />

            {modoPrimeiroAcesso && (
              <>
                <label className="form-label" htmlFor="confirmar-senha">
                  Confirmar nova senha
                </label>
                <input
                  id="confirmar-senha"
                  className="form-input"
                  type="password"
                  autoComplete="new-password"
                  placeholder="Repita a senha criada"
                  value={confirmarSenha}
                  onChange={(e) => setConfirmarSenha(e.target.value)}
                  required
                />
              </>
            )}

            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}

            <Btn type="submit" className="login-submit" disabled={carregando}>
              <span>
                {carregando
                  ? modoPrimeiroAcesso
                    ? "Ativando conta…"
                    : "Entrando…"
                  : modoPrimeiroAcesso
                    ? "Ativar conta e entrar"
                    : `Entrar como ${activeRole.label}`}
              </span>
              <span aria-hidden="true">→</span>
            </Btn>

            {role === "patient" && (
              <button
                type="button"
                className="demo-fill-btn"
                style={{ marginTop: "0.75rem", width: "100%", textAlign: "center" }}
                onClick={() => {
                  setModoPrimeiroAcesso((v) => !v);
                  setError("");
                }}
              >
                {modoPrimeiroAcesso
                  ? "← Já ativei minha conta, voltar ao login"
                  : "Primeiro acesso? Ative sua conta com o CPF"}
              </button>
            )}
          </form>

          {/* Credenciais de desenvolvimento do perfil selecionado */}
          {import.meta.env.DEV && (
            <div className="demo-notice">
              <span aria-hidden="true">ⓘ</span>
              <div className="demo-notice-body">
                <p>
                  <strong>Conta de demonstração ({activeRole.label}):</strong>{" "}
                  <code>{activeRole.demoEmail}</code> /{" "}
                  <code>{activeRole.demoPass}</code>
                </p>
                <button
                  type="button"
                  className="demo-fill-btn"
                  onClick={() => {
                    setEmail(activeRole.demoEmail);
                    setPassword(activeRole.demoPass);
                    setError("");
                  }}
                >
                  Preencher credenciais de {activeRole.label}
                </button>
              </div>
            </div>
          )}

          <p className="login-legal">Ambiente acadêmico · Dados fictícios</p>
        </div>
      </section>
    </main>
  );
}
