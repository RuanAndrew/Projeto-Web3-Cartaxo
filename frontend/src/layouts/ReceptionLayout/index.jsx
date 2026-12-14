import { useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { sair } from "../../services/autenticacao.js";
import { obterUsuario } from "../../utils/auth.js";

const receptionNavigation = [
  {
    label: "Agendamento",
    path: "/recepcao/agenda",
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="12" cy="12" r="10" />
        <polyline points="12 6 12 12 16 14" />
      </svg>
    ),
  },
  {
    label: "Consultas",
    path: "/recepcao/consultas",
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="11" cy="11" r="8" />
        <line x1="21" y1="21" x2="16.65" y2="16.65" />
      </svg>
    ),
  },
  {
    label: "Pacientes",
    path: "/recepcao/pacientes",
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
        <path d="M16 3.13a4 4 0 0 1 0 7.75" />
      </svg>
    ),
  },
];

const TITLES = {
  "/recepcao/agenda": "Agendamento de Consultas",
  "/recepcao/agenda/calendario": "Calendário da Agenda",
  "/recepcao/consultas": "Consultas e Histórico",
  "/recepcao/pacientes": "Cadastro de Pacientes",
  "/recepcao/perfil": "Perfil",
};

function obterIniciais(nome = "") {
  const partes = String(nome || "").trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return "AT";
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return `${partes[0][0]}${partes[partes.length - 1][0]}`.toUpperCase();
}

export default function ReceptionLayout() {
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const usuario = obterUsuario();

  async function handleSair(event) {
    event.preventDefault();
    setMenuOpen(false);
    await sair();
    navigate("/", { replace: true });
  }
  const nomeExibicao = usuario?.nome || "Recepção";
  const iniciais = obterIniciais(nomeExibicao);

  const pageTitle = TITLES[location.pathname] || "Central de Recepção";

  const formattedDate = new Intl.DateTimeFormat("pt-BR", {
    weekday: "long",
    day: "2-digit",
    month: "long",
  }).format(new Date());

  return (
    <div className="doctor-shell admin-shell">
      {menuOpen && (
        <button
          type="button"
          className="sidebar-backdrop"
          aria-label="Fechar menu"
          onClick={() => setMenuOpen(false)}
        />
      )}

      <aside className={`doctor-sidebar ${menuOpen ? "sidebar-open" : ""}`}>
        <Link
          to="/recepcao/agenda"
          className="brand"
          onClick={() => setMenuOpen(false)}
        >
          <span className="brand-symbol">C</span>

          <span className="brand-copy">
            <span className="brand-title-row">
              <strong>Clínica</strong>
              <span className="workspace-role-tag workspace-role-tag-admin">
                Recepção
              </span>
            </span>
          </span>
        </Link>

        <nav
          className="doctor-navigation sidebar-nav-top"
          aria-label="Navegação da recepção"
        >
          {receptionNavigation.map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              onClick={() => setMenuOpen(false)}
              className={({ isActive }) =>
                `nav-link ${isActive ? "nav-link-active" : ""}`
              }
            >
              <span className="nav-icon" aria-hidden="true">
                {item.icon}
              </span>
              <strong className="nav-title">{item.label}</strong>
            </NavLink>
          ))}
          <NavLink
            to="/recepcao/perfil"
            onClick={() => setMenuOpen(false)}
            className={({ isActive }) =>
              `nav-link ${isActive ? "nav-link-active" : ""}`
            }
          >
            <span className="nav-icon" aria-hidden="true">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                <circle cx="12" cy="7" r="4" />
              </svg>
            </span>
            <strong className="nav-title">Perfil</strong>
          </NavLink>
        </nav>

        <div className="sidebar-spacer" />

        <div className="sidebar-footer-card">
          <div className="sidebar-profile">
            <div className="profile-avatar">{iniciais}</div>

            <div className="profile-copy">
              <strong>{nomeExibicao}</strong>
              <small>Atendente</small>
            </div>
          </div>

          <Link
            className="sidebar-logout"
            to="/"
            onClick={handleSair}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" y1="12" x2="9" y2="12" />
            </svg>
            <span>Sair da conta</span>
          </Link>
        </div>
      </aside>

      <div className="doctor-main">
        <header className="doctor-topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="mobile-menu-button"
              aria-label="Abrir menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((open) => !open)}
            >
              ☰
            </button>

            <h1 className="topbar-title">{pageTitle}</h1>
          </div>

          <div className="topbar-right">
            <span className="topbar-date">{formattedDate}</span>
          </div>
        </header>

        <main className="doctor-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
