import { useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { sair } from "../../services/autenticacao.js";
import { obterUsuario } from "../../utils/auth.js";

const adminNavigation = [
  {
    label: "Cadastrar Usuários",
    path: "/admin/cadastro",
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
        <line x1="19" y1="8" x2="19" y2="14" />
        <line x1="22" y1="11" x2="16" y2="11" />
      </svg>
    ),
  },
  {
    label: "Lista de Usuários",
    path: "/admin/usuarios",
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
  {
    label: "Profissionais",
    path: "/admin/profissionais",
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z" />
        <path d="M5 20v-1a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v1" />
        <path d="M12 14v4" />
        <path d="M10 16h4" />
      </svg>
    ),
  },
  {
    label: "Especialidades",
    path: "/admin/especialidades",
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
      </svg>
    ),
  },
];

const TITLES = {
  "/admin/cadastro": "Cadastro de Usuários e Acessos",
  "/admin/usuarios": "Usuários Cadastrados",
  "/admin/profissionais": "Profissionais de Saúde",
  "/admin/especialidades": "Especialidades Clínicas",
};

function obterIniciais(nome = "") {
  const partes = String(nome || "").trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return "AD";
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return `${partes[0][0]}${partes[partes.length - 1][0]}`.toUpperCase();
}

export default function AdminLayout() {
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
  const nomeExibicao = usuario?.nome || "Administrador";
  const iniciais = obterIniciais(nomeExibicao);

  const pageTitle = TITLES[location.pathname] || "Painel do Administrador";

  const formattedDate = new Intl.DateTimeFormat("pt-BR", {
    weekday: "long",
    day: "2-digit",
    month: "long",
  }).format(new Date());

  return (
    <div className="doctor-shell superadmin-shell">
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
          to="/admin/cadastro"
          className="brand"
          onClick={() => setMenuOpen(false)}
        >
          <span className="brand-symbol">C</span>

          <span className="brand-copy">
            <span className="brand-title-row">
              <strong>Clínica</strong>
              <span className="workspace-role-tag workspace-role-tag-superadmin">
                Admin
              </span>
            </span>
            <small>Acesso total · Alto privilégio</small>
          </span>
        </Link>

        <div className="sidebar-section-label">ADMINISTRAÇÃO DE ACESSOS</div>

        <nav className="doctor-navigation" aria-label="Navegação administrativa">
          {adminNavigation.map((item) => (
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
        </nav>

        <div className="sidebar-spacer" />

        <div className="sidebar-footer-card">
          <div className="sidebar-profile">
            <div className="profile-avatar">{iniciais}</div>

            <div className="profile-copy">
              <strong>{nomeExibicao}</strong>
              <small>Administrador</small>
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

            <div>
              <p className="topbar-context">Painel do Administrador</p>
              <h1 className="topbar-title">{pageTitle}</h1>
            </div>
          </div>

          <div className="topbar-right">
            <span className="topbar-workspace-pill topbar-workspace-pill-superadmin">
              <span className="topbar-workspace-dot" aria-hidden="true" />
              Modo Admin
            </span>
            <span className="topbar-date">{formattedDate}</span>
            <div className="topbar-avatar">{iniciais}</div>
          </div>
        </header>

        <main className="doctor-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
