import { useState } from "react";
import { atualizarMeusDadosAcesso } from "../services/autenticacao.js";
import { obterUsuario } from "../utils/auth.js";

export default function DadosAcessoCard() {
  const usuarioConta = obterUsuario();
  const [form, setForm] = useState({
    emailAcesso: usuarioConta?.email || "",
    senhaAtual: "",
    novaSenha: "",
    confirmarSenha: "",
  });
  const [salvando, setSalvando] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [erro, setErro] = useState("");

  async function handleSalvar(e) {
    e.preventDefault();
    if (salvando) return;
    setErro("");
    setFeedback("");

    if (!form.senhaAtual) {
      setErro("Informe sua senha atual para confirmar a alteração.");
      return;
    }

    if (form.novaSenha && form.novaSenha.length < 6) {
      setErro("A nova senha deve ter pelo menos 6 caracteres.");
      return;
    }

    if (form.novaSenha !== form.confirmarSenha) {
      setErro("A confirmação da nova senha não confere.");
      return;
    }

    setSalvando(true);
    try {
      const sessao = await atualizarMeusDadosAcesso({
        email: form.emailAcesso,
        senhaAtual: form.senhaAtual,
        novaSenha: form.novaSenha || undefined,
      });

      setForm({
        emailAcesso: sessao?.usuario?.email || form.emailAcesso,
        senhaAtual: "",
        novaSenha: "",
        confirmarSenha: "",
      });
      setFeedback("Seus dados de acesso foram atualizados com sucesso!");
    } catch (err) {
      setErro(err.message || "Não foi possível atualizar os dados de acesso.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <section className="card">
      <div className="patient-profile-head">
        <div>
          <h2 className="card-title">Dados de acesso e segurança</h2>
          <p className="card-description">
            Atualize o e-mail e a senha utilizados para entrar no sistema.
          </p>
        </div>
      </div>

      {erro && (
        <div role="alert" className="clinical-alert clinical-alert-error">
          <div className="clinical-alert-body">
            <strong>Não foi possível atualizar</strong>
            <p>{erro}</p>
          </div>
          <div className="clinical-alert-actions">
            <button
              type="button"
              className="clinical-alert-close"
              aria-label="Fechar aviso"
              onClick={() => setErro("")}
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {feedback && (
        <div role="status" className="clinical-alert clinical-alert-success">
          <div className="clinical-alert-body">
            <strong>Dados atualizados</strong>
            <p>{feedback}</p>
          </div>
          <div className="clinical-alert-actions">
            <button
              type="button"
              className="clinical-alert-close"
              aria-label="Fechar aviso"
              onClick={() => setFeedback("")}
            >
              ✕
            </button>
          </div>
        </div>
      )}

      <form className="patient-structured-form" onSubmit={handleSalvar}>
        <div className="patient-grid patient-grid-contact">
          <label className="patient-field">
            <span>E-mail de login</span>
            <input
              type="email"
              required
              value={form.emailAcesso}
              onChange={(e) =>
                setForm({ ...form, emailAcesso: e.target.value })
              }
            />
          </label>

          <label className="patient-field">
            <span>Senha atual *</span>
            <input
              type="password"
              required
              placeholder="••••••••"
              value={form.senhaAtual}
              onChange={(e) =>
                setForm({ ...form, senhaAtual: e.target.value })
              }
            />
          </label>

          <label className="patient-field">
            <span>Nova senha (opcional)</span>
            <input
              type="password"
              placeholder="Mínimo 6 caracteres"
              value={form.novaSenha}
              onChange={(e) =>
                setForm({ ...form, novaSenha: e.target.value })
              }
            />
          </label>

          <label className="patient-field">
            <span>Confirmar nova senha</span>
            <input
              type="password"
              placeholder="Repita a nova senha"
              value={form.confirmarSenha}
              onChange={(e) =>
                setForm({ ...form, confirmarSenha: e.target.value })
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
            {salvando ? "Salvando..." : "Salvar dados de acesso"}
          </button>
        </div>
      </form>
    </section>
  );
}