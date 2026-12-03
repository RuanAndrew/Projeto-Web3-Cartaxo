import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import Btn from "../components/Btn.jsx";
import { ApiError } from "../utils/api.js";
import { rotaPorPerfil } from "../utils/auth.js";
import { ativarPrimeiroAcesso, entrar } from "../services/autenticacao.js";

const DEMO_ACCOUNTS = [
  {
    id: "PROFISSIONAL",
    label: "Profissional",
    email: "profissional@clinica.dev",
    pass: "prof123",
  },
  {
    id: "ATENDENTE",
    label: "Atendente",
    email: "atendente@clinica.dev",
    pass: "atende123",
  },
  {
    id: "PACIENTE",
    label: "Paciente",
    email: "paciente@clinica.dev",
    pass: "paciente123",
  },
  {
    id: "ADMIN",
    label: "Admin",
    email: "admin@clinica.dev",
    pass: "admin123",
  },
];

export default function Login() {
  const location = useLocation();
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(location.state?.aviso || "");
  const [carregando, setCarregando] = useState(false);
  const [modoPrimeiroAcesso, setModoPrimeiroAcesso] = useState(false);
  const [cpfPrimeiroAcesso, setCpfPrimeiroAcesso] = useState("");
  const [confirmarSenha, setConfirmarSenha] = useState("");

  useEffect(() => {
    if (location.state?.aviso) {
      setError(location.state.aviso);
    }
  }, [location.state]);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");

    // 1. Fluxo de Primeiro Acesso (Ativação de conta de paciente pelo CPF)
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

    // 2. Fluxo de Login Unificado — o servidor identifica o perfil automaticamente
    if (!email.trim() || !password) {
      setError("Preencha o e-mail e a senha para continuar.");
      return;
    }

    setCarregando(true);
    try {
      const sessao = await entrar(email, password);
      const perfil = sessao.usuario?.perfil;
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

          <h2 className="login-heading">
            {modoPrimeiroAcesso ? "Ativar primeiro acesso" : "Acesse sua conta"}
          </h2>

          <p className="login-subtitle">
            {modoPrimeiroAcesso
              ? "Informe o CPF cadastrado na recepção e defina seu e-mail e senha de acesso."
              : "Informe seu e-mail e senha. O sistema identifica automaticamente o seu perfil de acesso."}
          </p>

          <form className="login-form" onSubmit={handleSubmit}>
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
              placeholder="seu.email@clinica.dev"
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
                    : "Entrar"}
              </span>
              <span aria-hidden="true">→</span>
            </Btn>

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
                ? "← Voltar para o login"
                : "Primeiro acesso como paciente? Ativar conta com CPF"}
            </button>
          </form>

          {/* Credenciais rápidas de demonstração em desenvolvimento */}
          {import.meta.env.DEV && !modoPrimeiroAcesso && (
            <div className="demo-notice">
              <span aria-hidden="true">ⓘ</span>
              <div className="demo-notice-body">
                <p>
                  <strong>Contas de demonstração (preencher rápido):</strong>
                </p>
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    gap: "0.45rem",
                    marginTop: "0.4rem",
                  }}
                >
                  {DEMO_ACCOUNTS.map((acc) => (
                    <button
                      key={acc.id}
                      type="button"
                      className="demo-fill-btn"
                      onClick={() => {
                        setEmail(acc.email);
                        setPassword(acc.pass);
                        setError("");
                      }}
                    >
                      {acc.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          <p className="login-legal">Ambiente acadêmico · Dados fictícios</p>
        </div>
      </section>
    </main>
  );
}
