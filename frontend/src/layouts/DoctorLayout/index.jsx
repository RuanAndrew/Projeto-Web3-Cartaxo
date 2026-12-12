import { useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { sair } from "../../services/autenticacao.js";
import { obterUsuario } from "../../utils/auth.js";
import { useToast } from "../../components/ToastProvider.jsx";

const clinicalNavigation = [
  {
    label: "Agenda",
    path: "/agenda",
    end: true,
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <rect x="3" y="4" width="18" height="18" rx="2" />
        <line x1="16" y1="2" x2="16" y2="6" />
        <line x1="8" y1="2" x2="8" y2="6" />
        <line x1="3" y1="10" x2="21" y2="10" />
      </svg>
    ),
  },
  {
    label: "Consultas",
    path: "/historico",
    end: false,
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="12" cy="12" r="9" />
        <polyline points="12 7 12 12 15 15" />
      </svg>
    ),
  },
  {
    label: "Prontuários",
    path: "/prontuarios",
    end: false,
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
        <polyline points="14 2 14 8 20 8" />
        <line x1="16" y1="13" x2="8" y2="13" />
        <line x1="16" y1="17" x2="8" y2="17" />
        <line x1="10" y1="9" x2="8" y2="9" />
      </svg>
    ),
  },
  {
    label: "Exercícios",
    path: "/exercicios",
    end: false,
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M6.5 6.5h11" />
        <path d="M6.5 17.5h11" />
        <path d="M3 10v4" />
        <path d="M21 10v4" />
        <path d="M6 8v8" />
        <path d="M18 8v8" />
      </svg>
    ),
  },
];

function obterIniciais(nome = "") {
  const partes = String(nome || "").trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return "MD";
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return `${partes[0][0]}${partes[partes.length - 1][0]}`.toUpperCase();
}

export default function DoctorLayout() {
  const [menuOpen, setMenuOpen] = useState(false);
  const { showToast } = useToast();
  const location = useLocation();
  const navigate = useNavigate();
  const usuario = obterUsuario();

  async function handleSair(event) {
    event.preventDefault();
    setMenuOpen(false);
    await sair();
    navigate("/", { replace: true });
  }
  const nomeBruto = usuario?.nome || "";
  const nomeExibicao = nomeBruto || "Profissional de Saúde";
  const iniciais = obterIniciais(nomeExibicao);

  const pageTitle = location.pathname.startsWith("/prontuario/")
    ? "Prontuário eletrônico"
    : location.pathname === "/prontuarios"
      ? "Prontuários"
      : location.pathname === "/historico" ||
          location.pathname === "/agenda/historico"
        ? "Consultas"
        : location.pathname === "/exercicios"
          ? "Exercícios"
          : location.pathname === "/pacientes"
            ? "Pacientes"
            : location.pathname === "/medico/perfil"
              ? "Meu perfil"
              : "Agenda clínica";
  const formattedDate = new Intl.DateTimeFormat("pt-BR", {
    weekday: "long",
    day: "2-digit",
    month: "long",
  }).format(new Date());

  return (
    <div className="doctor-shell">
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
          to="/agenda"
          className="brand"
          onClick={() => setMenuOpen(false)}
        >
          <span className="brand-symbol">C</span>

          <span className="brand-copy">
            <span className="brand-title-row">
              <strong>Clínica</strong>
              <span className="workspace-role-tag workspace-role-tag-doctor">
                Clínico
              </span>
            </span>
            <small>Área clínica</small>
          </span>
        </Link>

        <div className="sidebar-section-label">ÁREA CLÍNICA</div>

        <nav className="doctor-navigation" aria-label="Navegação clínica">
          {clinicalNavigation.map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.end}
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

        <div className="sidebar-section-label sidebar-section-spaced">OUTROS</div>

        <nav className="doctor-navigation" aria-label="Outros">
          <NavLink
            to="/medico/perfil"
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
            <strong className="nav-title">Meu perfil</strong>
          </NavLink>
        </nav>

        <div className="sidebar-spacer" />

        <div className="sidebar-footer-card">
          <Link
            to="/medico/perfil"
            className="sidebar-profile"
            onClick={() => setMenuOpen(false)}
            title="Acessar Meu perfil"
          >
            <div className="profile-avatar">{iniciais}</div>

            <div className="profile-copy">
              <strong>{nomeExibicao}</strong>
              <small>Profissional de saúde</small>
            </div>
          </Link>
            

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
              <p className="topbar-context">Espaço de trabalho</p>
              <h1 className="topbar-title">{pageTitle}</h1>
            </div>
          </div>

          <div className="topbar-right">
            <span className="topbar-workspace-pill topbar-workspace-pill-doctor">
              <span className="topbar-workspace-dot" aria-hidden="true" />
              Profissional de Saúde
            </span>
            <span className="topbar-date">{formattedDate}</span>

            <button
              type="button"
              className="notification-button"
              aria-label="Notificações demonstrativas"
              onClick={() =>
                showToast("As notificações serão integradas posteriormente.")
              }
            >
              ♧
            </button>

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
