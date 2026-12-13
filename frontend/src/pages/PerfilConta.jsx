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
      <section className="card profile-hero-card">
        <div className="profile-hero-main">
          <span className="profile-hero-avatar" aria-hidden="true">
            {obterIniciais(prof?.nome || nome)}
          </span>
          <div className="profile-hero-copy">
            <h2 className="profile-hero-name">{prof?.nome || nome}</h2>
            <div className="profile-hero-pills">
              <span className="profile-meta-pill profile-meta-pill-role">
                {perfilLabel}
              </span>
              {usuario?.email && (
                <span className="profile-meta-pill">{usuario.email}</span>
              )}
              {prof?.documento_registro && (
                <span className="profile-meta-pill">
                  {prof.documento_registro}
                </span>
              )}
              {prof?.especialidades?.map((esp) => (
                <span key={esp.id} className="specialty-tag">
                  {esp.nome}
                </span>
              ))}
            </div>
          </div>
        </div>
      </section>

      <div
        className={ehProf ? "profile-cards-grid" : "profile-cards-single"}
      >
        {ehProf && (
          <section className="card profile-section-card">
            <h2 className="card-title">Contato profissional</h2>

            {errMsg && (
              <div role="alert" className="clinical-alert clinical-alert-error">
                <div className="clinical-alert-body">
                  <strong>Erro</strong>
                  <p>{errMsg}</p>
                </div>
                <button
                  type="button"
                  className="clinical-alert-close"
                  onClick={() => setErrMsg("")}
                >
                  ✕
                </button>
              </div>
            )}

            {okMsg && (
              <div role="status" className="clinical-alert clinical-alert-success">
                <div className="clinical-alert-body">
                  <strong>Contato atualizado</strong>
                  <p>{okMsg}</p>
                </div>
                <button
                  type="button"
                  className="clinical-alert-close"
                  onClick={() => setOkMsg("")}
                >
                  ✕
                </button>
              </div>
            )}

            {carregando ? (
              <p className="card-description">Carregando...</p>
            ) : !prof ? (
              <p className="card-description">
                Nenhum cadastro profissional vinculado.
              </p>
            ) : (
              <form
                className="patient-structured-form profile-compact-form"
                onSubmit={salvarContato}
              >
                <div className="profile-2col-grid">
                  <label className="patient-field">
                    <span>Telefone / WhatsApp</span>
                    <input
                      type="tel"
                      placeholder="(81) 99999-9999"
                      value={form.telefone}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          telefone: formatarTelefone(e.target.value),
                        })
                      }
                    />
                  </label>

                  <label className="patient-field">
                    <span>E-mail de contato</span>
                    <input
                      type="email"
                      placeholder="contato@clinica.dev"
                      value={form.emailContato}
                      onChange={(e) =>
                        setForm({ ...form, emailContato: e.target.value })
                      }
                    />
                  </label>

                  <label className="patient-field">
                    <span>Registro no conselho</span>
                    <input
                      type="text"
                      disabled
                      value={prof.documento_registro || ""}
                    />
                  </label>

                  <label className="patient-field">
                    <span>Especialidades</span>
                    <input
                      type="text"
                      disabled
                      value={
                        prof.especialidades?.length
                          ? prof.especialidades.map((x) => x.nome).join(", ")
                          : "Nenhuma vinculada"
                      }
                    />
                  </label>
                </div>

                <div className="patient-form-footer">
                  <span />
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={salvando}
                  >
                    {salvando ? "Salvando..." : "Salvar contato"}
                  </button>
                </div>
              </form>
            )}
          </section>
        )}

        <DadosAcessoCard />
      </div>
    </main>
  );
}