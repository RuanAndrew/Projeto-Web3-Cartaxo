import { useEffect, useState } from "react";
import DadosAcessoCard from "../components/DadosAcessoCard.jsx";
import { atualizarContatoProfissional, listarProfissionais } from "../services/profissionaisApi.js";
import { obterUsuario } from "../utils/auth.js";

const PERFIL_LABELS = { ADMIN: "Administrador(a)", ATENDENTE: "Atendente / Recepção", PROFISSIONAL: "Profissional de Saúde", PACIENTE: "Paciente" };

function obterIniciais(nome = "") {
  const p = String(nome || "").trim().split(/\s+/).filter(Boolean);
  return p.length === 0 ? "US" : p.length === 1 ? p[0].slice(0, 2).toUpperCase() : `${p[0][0]}${p[p.length - 1][0]}`.toUpperCase();
}

function formatarTelefone(v = "") {
  const d = String(v || "").replace(/\D/g, "").slice(0, 11);
  if (d.length <= 2) return d;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

export default function PerfilConta() {
  const usuario = obterUsuario();
  const ehProf = usuario?.perfil === "PROFISSIONAL";
  const nome = usuario?.nome || "Usuário";
  const perfilLabel = PERFIL_LABELS[usuario?.perfil] || usuario?.perfil || "Usuário";
  const [prof, setProf] = useState(null);
  const [carregando, setCarregando] = useState(ehProf);
  const [form, setForm] = useState({ telefone: "", emailContato: usuario?.email || "" });
  const [salvando, setSalvando] = useState(false);
  const [okMsg, setOkMsg] = useState("");
  const [errMsg, setErrMsg] = useState("");

  useEffect(() => {
    if (!ehProf) return;
    let ativo = true;
    listarProfissionais({ limit: 200 }).then((lista) => {
      if (!ativo || !Array.isArray(lista)) return;
      const em = String(usuario?.email || "").trim().toLowerCase();
      const nm = String(usuario?.nome || "").trim().toLowerCase();
      const achado = lista.find((p) => String(p.email_contato || "").trim().toLowerCase() === em) || lista.find((p) => String(p.nome || "").trim().toLowerCase() === nm) || null;
      if (achado) {
        setProf(achado);
        setForm({ telefone: achado.telefone || "", emailContato: achado.email_contato || usuario?.email || "" });
      }
    }).catch((e) => ativo && setErrMsg(e.message || "Erro ao carregar contato.")).finally(() => ativo && setCarregando(false));
    return () => { ativo = false; };
  }, [ehProf, usuario?.email, usuario?.nome]);

  async function salvarContato(e) {
    e.preventDefault();
    if (!prof || salvando) return;
    setErrMsg(""); setOkMsg(""); setSalvando(true);
    try {
      const up = await atualizarContatoProfissional(prof.id, { telefone: form.telefone.trim() || null, email_contato: form.emailContato.trim() || null });
      setProf(up);
      setForm({ telefone: up.telefone || "", emailContato: up.email_contato || "" });
      setOkMsg("Informações de contato profissional atualizadas!");
    } catch (e) { setErrMsg(e.message || "Erro ao salvar contato."); } finally { setSalvando(false); }
  }

  return (
    <main className="page-stack">
      <header className="page-heading">
        <div>
          <span className="eyebrow">MINHA CONTA</span>
          <h1 className="page-title">Meu perfil</h1>
          <p className="page-subtitle">Consulte os dados da sua conta, atualize seus contatos e gerencie seu acesso.</p>
        </div>
      </header>
      <section className="card">
        <div className="patient-profile-head">
          <span className="patient-mini-avatar" aria-hidden="true">{obterIniciais(prof?.nome || nome)}</span>
          <div>
            <h2 className="card-title">{prof?.nome || nome}</h2>
            <p className="card-description">E-mail: {usuario?.email || "Não informado"} · Perfil: {perfilLabel}{prof?.documento_registro ? ` · Registro: ${prof.documento_registro}` : ""}</p>
          </div>
        </div>
      </section>
      {ehProf && (
        <section className="card">
          <div className="patient-profile-head">
            <div>
              <h2 className="card-title">Informações de contato profissional</h2>
              <p className="card-description">Mantenha seu telefone e e-mail de contato atualizados para a equipe clínica.</p>
            </div>
          </div>
          {errMsg && <div role="alert" className="clinical-alert clinical-alert-error"><div className="clinical-alert-body"><strong>Erro</strong><p>{errMsg}</p></div><button type="button" className="clinical-alert-close" onClick={() => setErrMsg("")}>✕</button></div>}
          {okMsg && <div role="status" className="clinical-alert clinical-alert-success"><div className="clinical-alert-body"><strong>Contato atualizado</strong><p>{okMsg}</p></div><button type="button" className="clinical-alert-close" onClick={() => setOkMsg("")}>✕</button></div>}
          {carregando ? <p className="card-description">Carregando...</p> : !prof ? <p className="card-description">Nenhum cadastro profissional vinculado.</p> : (
            <form className="patient-structured-form" onSubmit={salvarContato}>
              <div className="patient-grid patient-grid-contact">
                <label className="patient-field"><span>Telefone / WhatsApp</span><input type="tel" placeholder="(81) 99999-9999" value={form.telefone} onChange={(e) => setForm({ ...form, telefone: formatarTelefone(e.target.value) })} /></label>
                <label className="patient-field"><span>E-mail de contato</span><input type="email" placeholder="contato@clinica.dev" value={form.emailContato} onChange={(e) => setForm({ ...form, emailContato: e.target.value })} /></label>
                <label className="patient-field"><span>Registro no conselho</span><input type="text" disabled value={prof.documento_registro || ""} /></label>
                <label className="patient-field"><span>Especialidades</span><input type="text" disabled value={prof.especialidades?.length ? prof.especialidades.map((x) => x.nome).join(", ") : "Nenhuma vinculada"} /></label>
              </div>
              <div className="patient-form-footer"><span /><button type="submit" className="btn btn-primary" disabled={salvando}>{salvando ? "Salvando..." : "Salvar contato"}</button></div>
            </form>
          )}
        </section>
      )}
      <DadosAcessoCard />
    </main>
  );
}