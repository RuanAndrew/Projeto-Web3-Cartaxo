import DadosAcessoCard from "../components/DadosAcessoCard.jsx";
import { obterUsuario } from "../utils/auth.js";

const PERFIL_LABELS = {
  ADMIN: "Administrador(a)",
  ATENDENTE: "Atendente / Recepção",
  PROFISSIONAL: "Profissional de Saúde",
  PACIENTE: "Paciente",
};

function obterIniciais(nome = "") {
  const partes = String(nome || "").trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return "US";
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return `${partes[0][0]}${partes[partes.length - 1][0]}`.toUpperCase();
}

export default function PerfilConta() {
  const usuario = obterUsuario();
  const nome = usuario?.nome || "Usuário";
  const perfilLabel = PERFIL_LABELS[usuario?.perfil] || usuario?.perfil || "Usuário";

  return (
    <main className="page-stack">
      <header className="page-heading">
        <div>
          <span className="eyebrow">MINHA CONTA</span>
          <h1 className="page-title">Meu perfil</h1>
          <p className="page-subtitle">
            Consulte os dados da sua conta e gerencie seu e-mail e senha de acesso.
          </p>
        </div>
      </header>

      <section className="card">
        <div className="patient-profile-head">
          <span className="patient-mini-avatar" aria-hidden="true">
            {obterIniciais(nome)}
          </span>
          <div>
            <h2 className="card-title">{nome}</h2>
            <p className="card-description">
              E-mail: {usuario?.email || "Não informado"} · Perfil: {perfilLabel}
            </p>
          </div>
        </div>
      </section>

      <DadosAcessoCard />
    </main>
  );
}