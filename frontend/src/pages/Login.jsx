import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import Btn from "../components/Btn.jsx";
import { ApiError } from "../utils/api.js";
import { rotaPorPerfil } from "../utils/auth.js";
import {
  ativarPrimeiroAcesso,
  autocadastrarPaciente,
  entrar,
} from "../services/autenticacao.js";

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

function formatarCpf(valor = "") {
  return valor
    .replace(/\D/g, "")
    .slice(0, 11)
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d{1,2})$/, "$1-$2");
}

function formatarTelefone(valor = "") {
  const n = valor.replace(/\D/g, "").slice(0, 11);
  return n.length > 10
    ? n.replace(/(\d{2})(\d{5})(\d{4})/, "($1) $2-$3")
    : n.replace(/(\d{2})(\d{4})(\d{0,4})/, "($1) $2-$3");
}

export default function Login() {
  const location = useLocation();
  const navigate = useNavigate();

  // "login" | "autocadastro" | "primeiro-acesso"
  const [modo, setModo] = useState("login");

  const [nomeCompleto, setNomeCompleto] = useState("");
  const [cpf, setCpf] = useState("");
  const [dataNascimento, setDataNascimento] = useState("");
  const [telefone, setTelefone] = useState("");
  const [sexo, setSexo] = useState("NAO_INFORMAR");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmarSenha, setConfirmarSenha] = useState("");

  const [error, setError] = useState(location.state?.aviso || "");
  const [carregando, setCarregando] = useState(false);

  useEffect(() => {
    if (location.state?.aviso) {
      setError(location.state.aviso);
    }
  }, [location.state]);

  function trocarModo(novoModo) {
    setModo(novoModo);
    setError("");
    setPassword("");
    setConfirmarSenha("");
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");

    // 1. Autocadastro completo de novo paciente (sem pré-cadastro na recepção)
    if (modo === "autocadastro") {
      const cpfDigitos = cpf.replace(/\D/g, "");
      if (nomeCompleto.trim().length < 2) {
        setError("Informe seu nome completo.");
        return;
      }
      if (cpfDigitos.length !== 11) {
        setError("Informe os 11 dígitos do seu CPF.");
        return;
      }
      if (!dataNascimento) {
        setError("Informe sua data de nascimento.");
        return;
      }
      if (telefone.replace(/\D/g, "").length < 10) {
        setError("Informe um telefone válido com DDD.");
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
        const sessao = await autocadastrarPaciente({
          nome_completo: nomeCompleto,
          cpf: cpfDigitos,
          data_nascimento: dataNascimento,
          telefone_principal: telefone,
          sexo,
          email,
          senha: password,
        });
        navigate(rotaPorPerfil(sessao.usuario?.perfil || "PACIENTE"));
      } catch (erro) {
        setError(
          erro instanceof ApiError
            ? erro.message
            : "Não foi possível concluir seu cadastro. Verifique os dados."
        );
      } finally {
        setCarregando(false);
      }
      return;
    }

    // 2. Ativação de Primeiro Acesso (paciente já cadastrado pela recepção)
    if (modo === "primeiro-acesso") {
      const cpfDigitos = cpf.replace(/\D/g, "");
      if (cpfDigitos.length !== 11) {
        setError("Informe os 11 dígitos do seu CPF cadastrado na recepção.");
        return;
      }
      if (!dataNascimento) {
        setError("Informe sua data de nascimento para confirmar sua identidade.");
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
          data_nascimento: dataNascimento,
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

    // 3. Login unificado — o sistema detecta o perfil automaticamente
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

  const titulo =
    modo === "autocadastro"
      ? "Criar conta de paciente"
      : modo === "primeiro-acesso"
        ? "Ativar primeiro acesso"
        : "Acesse sua conta";

  const subtitulo =
    modo === "autocadastro"
      ? "Cadastre-se gratuitamente para agendar consultas e acompanhar seus atendimentos."
      : modo === "primeiro-acesso"
        ? "Já possui cadastro feito pela recepção? Confirme seu CPF e data de nascimento para ativar sua conta."
        : "Informe seu e-mail e senha. O sistema identifica automaticamente o seu perfil de acesso.";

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

          <span className="eyebrow">
            {modo === "login" ? "SEJA BEM-VINDO" : "PORTAL DO PACIENTE"}
          </span>

          <h2 className="login-heading">{titulo}</h2>

          <p className="login-subtitle">{subtitulo}</p>

          <form className="login-form" onSubmit={handleSubmit}>
            {modo === "autocadastro" && (
              <>
                <label className="form-label" htmlFor="nome-completo">
                  Nome completo
                </label>
                <input
                  id="nome-completo"
                  className="form-input"
                  minLength={2}
                  placeholder="Seu nome completo"
                  value={nomeCompleto}
                  onChange={(e) => setNomeCompleto(e.target.value)}
                  required
                />
              </>
            )}

            {(modo === "autocadastro" || modo === "primeiro-acesso") && (
              <>
                <label className="form-label" htmlFor="cpf-paciente">
                  CPF
                </label>
                <input
                  id="cpf-paciente"
                  className="form-input"
                  inputMode="numeric"
                  placeholder="000.000.000-00"
                  value={cpf}
                  onChange={(e) => setCpf(formatarCpf(e.target.value))}
                  required
                />
              </>
            )}

            {modo === "primeiro-acesso" && (
              <>
                <label className="form-label" htmlFor="data-nascimento-pa">
                  Data de nascimento
                </label>
                <input
                  id="data-nascimento-pa"
                  className="form-input"
                  type="date"
                  value={dataNascimento}
                  onChange={(e) => setDataNascimento(e.target.value)}
                  required
                />
              </>
            )}

            {modo === "autocadastro" && (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: "0.75rem",
                }}
              >
                <div>
                  <label className="form-label" htmlFor="data-nascimento">
                    Data de nascimento
                  </label>
                  <input
                    id="data-nascimento"
                    className="form-input"
                    type="date"
                    value={dataNascimento}
                    onChange={(e) => setDataNascimento(e.target.value)}
                    required
                  />
                </div>

                <div>
                  <label className="form-label" htmlFor="telefone-paciente">
                    Telefone / WhatsApp
                  </label>
                  <input
                    id="telefone-paciente"
                    className="form-input"
                    inputMode="tel"
                    placeholder="(00) 00000-0000"
                    value={telefone}
                    onChange={(e) =>
                      setTelefone(formatarTelefone(e.target.value))
                    }
                    required
                  />
                </div>
              </div>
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
              {modo === "login" ? "Senha" : "Criar senha (mínimo 6 caracteres)"}
            </label>

            <input
              id="password"
              className="form-input"
              type="password"
              autoComplete={
                modo === "login" ? "current-password" : "new-password"
              }
              placeholder="Digite sua senha"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />

            {(modo === "autocadastro" || modo === "primeiro-acesso") && (
              <>
                <label className="form-label" htmlFor="confirmar-senha">
                  Confirmar senha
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
                  ? modo === "autocadastro"
                    ? "Criando conta…"
                    : modo === "primeiro-acesso"
                      ? "Ativando conta…"
                      : "Entrando…"
                  : modo === "autocadastro"
                    ? "Criar minha conta e entrar"
                    : modo === "primeiro-acesso"
                      ? "Ativar conta e entrar"
                      : "Entrar"}
              </span>
              <span aria-hidden="true">→</span>
            </Btn>

            {/* Ações secundárias do Portal do Paciente */}
            {modo === "login" ? (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "0.45rem",
                  marginTop: "0.85rem",
                }}
              >
                <button
                  type="button"
                  className="demo-fill-btn"
                  style={{ width: "100%", textAlign: "center" }}
                  onClick={() => trocarModo("autocadastro")}
                >
                  Não tem cadastro? Criar conta como paciente
                </button>
                <button
                  type="button"
                  className="demo-fill-btn"
                  style={{ width: "100%", textAlign: "center" }}
                  onClick={() => trocarModo("primeiro-acesso")}
                >
                  Já foi cadastrado na recepção? Ativar primeiro acesso com CPF
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="demo-fill-btn"
                style={{
                  marginTop: "0.85rem",
                  width: "100%",
                  textAlign: "center",
                }}
                onClick={() => trocarModo("login")}
              >
                ← Voltar para o login
              </button>
            )}
          </form>

          {/* Credenciais rápidas de demonstração em desenvolvimento */}
          {import.meta.env.DEV && modo === "login" && (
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
