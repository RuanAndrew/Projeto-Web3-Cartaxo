import { useEffect, useMemo, useState } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import { sair } from "../../services/autenticacao.js";
import { lerPayload, obterToken } from "../../utils/auth.js";

const API_URL = (
  import.meta.env.VITE_API_URL || "http://localhost:8000"
).replace(/\/$/, "");

function extrairIniciais(nomeCompleto = "") {
  const partes = String(nomeCompleto).trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return "PA";
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return `${partes[0][0]}${partes[partes.length - 1][0]}`.toUpperCase();
}

export default function PatientLayout() {
  const navigate = useNavigate();
  const [nomePaciente, setNomePaciente] = useState("");

  async function handleSair(event) {
    event.preventDefault();
    await sair();
    navigate("/", { replace: true });
  }

  useEffect(() => {
    let ativo = true;
    const token = obterToken();
    if (!token) return;

    fetch(`${API_URL}/api/v1/pacientes/me`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (resp) => {
        if (!ativo || !resp.ok) return;
        const dados = await resp.json();
        const nome = String(dados?.nome_completo || dados?.nome || "").trim();
        if (nome) setNomePaciente(nome);
      })
      .catch(() => {});

    return () => {
      ativo = false;
    };
  }, []);

  const { nomeExibicao, iniciais } = useMemo(() => {
    if (nomePaciente) {
      return {
        nomeExibicao: nomePaciente,
        iniciais: extrairIniciais(nomePaciente),
      };
    }
    const token = obterToken();
    const payload = token ? lerPayload(token) : null;
    const fallback = String(payload?.nome || payload?.email?.split("@")[0] || "Paciente").trim();
    return {
      nomeExibicao: fallback,
      iniciais: extrairIniciais(fallback),
    };
  }, [nomePaciente]);

  return (
    <div className="patient-shell">
      <header className="patient-header">
        <div className="patient-header-inner">
          <Link to="/portal" className="patient-brand">
            <span className="brand-symbol">C</span>

            <span>
              <strong>Clínica</strong>
              <small>Portal do paciente</small>
            </span>
          </Link>

          <nav className="patient-navigation" aria-label="Menu do paciente">
            <NavLink
              to="/portal"
              end
              className={({ isActive }) =>
                `patient-nav-link ${isActive ? "patient-nav-link-active" : ""}`
              }
            >
              Meu tratamento
            </NavLink>

            <NavLink
              to="/portal/receitas"
              className={({ isActive }) =>
                `patient-nav-link ${isActive ? "patient-nav-link-active" : ""}`
              }
            >
              Minhas receitas
            </NavLink>

            <NavLink
              to="/portal/exercicios"
              className={({ isActive }) =>
                `patient-nav-link ${isActive ? "patient-nav-link-active" : ""}`
              }
            >
              Meus exercícios
            </NavLink>

            <NavLink
              to="/perfil"
              className={({ isActive }) =>
                `patient-nav-link ${isActive ? "patient-nav-link-active" : ""}`
              }
            >
              Meu perfil
            </NavLink>

            <Link to="/" className="patient-logout" onClick={handleSair}>
              Sair <span aria-hidden="true">↗</span>
            </Link>
          </nav>

          <div
            className="patient-header-avatar"
            title={nomeExibicao}
            aria-label={`Paciente ${nomeExibicao}`}
          >
            {iniciais}
          </div>
        </div>
      </header>

      <main className="patient-content">
        <Outlet />
      </main>

      <footer className="patient-footer">
        <span>Clínica · Portal do paciente</span>
        <span>Interface demonstrativa com dados fictícios</span>
      </footer>
    </div>
  );
}
