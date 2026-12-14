import { useState } from "react";
import { atualizarMeusDadosAcesso } from "../services/autenticacao.js";
import { obterUsuario } from "../utils/auth.js";

export default function DadosAcessoCard() {
  const usuarioConta = obterUsuario();
  const [aba, setAba] = useState("senha"); // "senha" | "email"
  const [emailAtual, setEmailAtual] = useState(usuarioConta?.email || "");
  const [form, setForm] = useState({
    emailAcesso: usuarioConta?.email || "",
    senhaAtual: "",
    novaSenha: "",
    confirmarSenha: "",
  });
  const [salvando, setSalvando] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [erro, setErro] = useState("");

  function trocarAba(novaAba) {
    setAba(novaAba);
    setErro("");
    setFeedback("");
    setForm((prev) => ({
      ...prev,
      senhaAtual: "",
      novaSenha: "",
      confirmarSenha: "",
    }));
  }

  async function handleSalvar(e) {
    e.preventDefault();
    if (salvando) return;
    setErro("");
    setFeedback("");

    if (!form.senhaAtual) {
      setErro("Informe sua senha atual para confirmar a alteração.");
      return;
    }

    if (aba === "senha") {
      if (form.novaSenha.length < 6) {
        setErro("A nova senha deve ter pelo menos 6 caracteres.");
        return;
      }
      if (form.novaSenha !== form.confirmarSenha) {
        setErro("A confirmação da nova senha não confere.");
        return;
      }
    } else {
      const novoEmail = form.emailAcesso.trim().toLowerCase();
      if (!novoEmail) {
        setErro("Informe o novo e-mail de login.");
        return;
      }
      if (novoEmail === emailAtual.trim().toLowerCase()) {
        setErro("Informe um e-mail diferente do atual.");
        return;
      }
    }

    setSalvando(true);
    try {
      const sessao = await atualizarMeusDadosAcesso({
        email: aba === "email" ? form.emailAcesso.trim() : emailAtual,
        senhaAtual: form.senhaAtual,
        novaSenha: aba === "senha" ? form.novaSenha : undefined,
      });

      const emailAtualizado = sessao?.usuario?.email || (aba === "email" ? form.emailAcesso.trim() : emailAtual);
      setEmailAtual(emailAtualizado);
      setForm({
        emailAcesso: emailAtualizado,
        senhaAtual: "",
        novaSenha: "",
        confirmarSenha: "",
      });
      setFeedback(
        aba === "senha"
          ? "Senha alterada com sucesso!"
          : "E-mail de login alterado com sucesso!"
      );
    } catch (err) {
      setErro(err.message || "Não foi possível atualizar os dados de acesso.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <section className="card profile-section-card">
      <div className="doctor-schedule-title-row">
        <h2 className="card-title">Acesso e segurança</h2>

        <div className="records-specialty-pills" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={aba === "senha"}
            className={`records-filter-pill ${
              aba === "senha" ? "records-filter-pill-active" : ""
            }`}
            onClick={() => trocarAba("senha")}
          >
            Alterar senha
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={aba === "email"}
            className={`records-filter-pill ${
              aba === "email" ? "records-filter-pill-active" : ""
            }`}
            onClick={() => trocarAba("email")}
          >
            Alterar e-mail
          </button>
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

      <form
        className="patient-structured-form profile-compact-form"
        onSubmit={handleSalvar}
      >
        {aba === "senha" ? (
          <div className="profile-2col-grid">
            <label className="patient-field" style={{ gridColumn: "1 / -1" }}>
              <span>Senha atual *</span>
              <input
                type="password"
                required
                placeholder="Digite sua senha atual"
                value={form.senhaAtual}
                onChange={(e) =>
                  setForm({ ...form, senhaAtual: e.target.value })
                }
              />
            </label>

            <label className="patient-field">
              <span>Nova senha *</span>
              <input
                type="password"
                required
                minLength={6}
                placeholder="Mínimo 6 caracteres"
                value={form.novaSenha}
                onChange={(e) =>
                  setForm({ ...form, novaSenha: e.target.value })
                }
              />
            </label>

            <label className="patient-field">
              <span>Confirmar nova senha *</span>
              <input
                type="password"
                required
                minLength={6}
                placeholder="Repita a nova senha"
                value={form.confirmarSenha}
                onChange={(e) =>
                  setForm({ ...form, confirmarSenha: e.target.value })
                }
              />
            </label>
          </div>
        ) : (
          <div className="profile-2col-grid">
            <label className="patient-field">
              <span>Novo e-mail de login *</span>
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
                placeholder="Confirme sua senha atual"
                value={form.senhaAtual}
                onChange={(e) =>
                  setForm({ ...form, senhaAtual: e.target.value })
                }
              />
            </label>
          </div>
        )}

        <div className="patient-form-footer">
          <span />
          <button
            type="submit"
            className="btn btn-primary"
            disabled={salvando}
          >
            {salvando
              ? "Salvando..."
              : aba === "senha"
                ? "Alterar senha"
                : "Alterar e-mail"}
          </button>
        </div>
      </form>
    </section>
  );
}
