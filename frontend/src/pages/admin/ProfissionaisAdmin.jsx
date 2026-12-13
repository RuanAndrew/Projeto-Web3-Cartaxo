import { useCallback, useEffect, useMemo, useState } from "react";

import Btn from "../../components/Btn.jsx";
import Card from "../../components/Card.jsx";
import { useToast } from "../../components/ToastProvider.jsx";
import { listarUsuarios } from "../../services/autenticacao.js";
import {
  alterarStatusProfissional,
  atualizarProfissional,
  criarEspecialidade,
  criarProfissional,
  definirEspecialidadesProfissional,
  listarEspecialidades,
  listarProfissionais,
  removerProfissional,
  sincronizarUsuariosProfissionais,
} from "../../services/profissionaisApi.js";

function iniciais(nome = "") {
  return nome
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");
}

export default function ProfissionaisAdmin() {
  const { showToast } = useToast();

  const [profissionais, setProfissionais] = useState([]);
  const [especialidades, setEspecialidades] = useState([]);
  const [loading, setLoading] = useState(true);

  // Filtros de listagem
  const [filtroNome, setFiltroNome] = useState("");
  const [filtroEspecialidade, setFiltroEspecialidade] = useState("");
  const [filtroStatus, setFiltroStatus] = useState("todos");

  // Formulário (cadastro / edição completa)
  const [editando, setEditando] = useState(null);
  const [nome, setNome] = useState("");
  const [documentoRegistro, setDocumentoRegistro] = useState("");
  const [telefone, setTelefone] = useState("");
  const [emailContato, setEmailContato] = useState("");
  const [ativo, setAtivo] = useState(true);
  const [especialidadesSelecionadas, setEspecialidadesSelecionadas] = useState(
    []
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  // Criação rápida de nova especialidade
  const [novaEspForm, setNovaEspForm] = useState("");
  const [criandoEsp, setCriandoEsp] = useState(false);

  // Edição rápida de especialidades direto na linha do médico
  const [espInlineProfId, setEspInlineProfId] = useState(null);
  const [espInlineIds, setEspInlineIds] = useState([]);
  const [salvandoEspInline, setSalvandoEspInline] = useState(false);

  const carregar = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [profsBase, esps, usuariosAuth] = await Promise.all([
        listarProfissionais({ limit: 200 }),
        listarEspecialidades(),
        listarUsuarios().catch(() => []),
      ]);
      const profsSincronizados = await sincronizarUsuariosProfissionais(
        usuariosAuth,
        profsBase
      ).catch(() => profsBase);

      setProfissionais(
        Array.isArray(profsSincronizados) ? profsSincronizados : []
      );
      setEspecialidades(Array.isArray(esps) ? esps : []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const profissionaisFiltrados = useMemo(() => {
    const termo = filtroNome.trim().toLowerCase();
    return profissionais.filter((prof) => {
      if (termo && !String(prof.nome || "").toLowerCase().includes(termo)) {
        return false;
      }
      if (
        filtroEspecialidade &&
        !(prof.especialidades || []).some(
          (e) => String(e.id) === String(filtroEspecialidade)
        )
      ) {
        return false;
      }
      if (filtroStatus === "ativos" && !prof.ativo) return false;
      if (filtroStatus === "inativos" && prof.ativo) return false;
      return true;
    });
  }, [profissionais, filtroNome, filtroEspecialidade, filtroStatus]);

  function toggleEspecialidade(id) {
    setEspecialidadesSelecionadas((atuais) =>
      atuais.includes(id)
        ? atuais.filter((item) => item !== id)
        : [...atuais, id]
    );
  }

  function toggleEspecialidadeInline(id) {
    setEspInlineIds((atuais) =>
      atuais.includes(id)
        ? atuais.filter((item) => item !== id)
        : [...atuais, id]
    );
  }

  async function handleCriarEspecialidadeRapida(selecionarInline = false) {
    const limpo = novaEspForm.trim();
    if (!limpo || criandoEsp) return;
    setCriandoEsp(true);
    try {
      const criada = await criarEspecialidade(limpo);
      setEspecialidades((atuais) =>
        [...atuais, criada].sort((a, b) =>
          a.nome.localeCompare(b.nome, "pt-BR")
        )
      );
      if (selecionarInline) {
        setEspInlineIds((atuais) =>
          atuais.includes(criada.id) ? atuais : [...atuais, criada.id]
        );
      } else {
        setEspecialidadesSelecionadas((atuais) =>
          atuais.includes(criada.id) ? atuais : [...atuais, criada.id]
        );
      }
      setNovaEspForm("");
      showToast(`Especialidade "${criada.nome}" criada.`);
    } catch (err) {
      showToast(err.message || "Erro ao criar especialidade.");
    } finally {
      setCriandoEsp(false);
    }
  }

  function abrirEdicaoEspecialidadesInline(prof) {
    if (espInlineProfId === prof.id) {
      setEspInlineProfId(null);
      return;
    }
    setEspInlineProfId(prof.id);
    setEspInlineIds((prof.especialidades || []).map((e) => e.id));
    setNovaEspForm("");
  }

  async function handleSalvarEspecialidadesInline(prof) {
    setSalvandoEspInline(true);
    try {
      const atualizado = await definirEspecialidadesProfissional(
        prof,
        espInlineIds
      );
      setProfissionais((atuais) =>
        atuais.map((p) =>
          p.id === prof.id
            ? { ...p, especialidades: atualizado.especialidades || [] }
            : p
        )
      );
      if (editando?.id === prof.id) {
        setEspecialidadesSelecionadas(
          (atualizado.especialidades || []).map((e) => e.id)
        );
      }
      setEspInlineProfId(null);
      showToast(`Especialidades de ${prof.nome} atualizadas.`);
    } catch (err) {
      showToast(err.message || "Erro ao salvar especialidades.");
    } finally {
      setSalvandoEspInline(false);
    }
  }

  function iniciarEdicao(prof) {
    setEditando(prof);
    setNome(prof.nome);
    setDocumentoRegistro(prof.documento_registro);
    setTelefone(prof.telefone || "");
    setEmailContato(prof.email_contato || "");
    setAtivo(prof.ativo);
    setEspecialidadesSelecionadas((prof.especialidades || []).map((e) => e.id));
    setError("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function limparFormulario() {
    setEditando(null);
    setNome("");
    setDocumentoRegistro("");
    setTelefone("");
    setEmailContato("");
    setAtivo(true);
    setEspecialidadesSelecionadas([]);
    setError("");
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");

    if (!nome.trim() || !documentoRegistro.trim()) {
      setError("Preencha o nome e o documento de registro no conselho.");
      return;
    }

    setSubmitting(true);
    try {
      if (editando) {
        await atualizarProfissional(editando.id, {
          nome: nome.trim(),
          documento_registro: documentoRegistro.trim(),
          telefone: telefone.trim() || null,
          email_contato: emailContato.trim() || null,
          usuario_id: editando.usuario_id || null,
          ativo,
        });

        await definirEspecialidadesProfissional(
          editando,
          especialidadesSelecionadas
        );

        showToast("Profissional atualizado com sucesso.");
      } else {
        await criarProfissional({
          nome: nome.trim(),
          documento_registro: documentoRegistro.trim(),
          telefone: telefone.trim() || null,
          email_contato: emailContato.trim() || null,
          ativo,
          especialidade_ids: especialidadesSelecionadas,
        });
        showToast("Profissional cadastrado com sucesso.");
      }

      limparFormulario();
      await carregar();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAlternarStatus(prof) {
    try {
      const atualizado = await alterarStatusProfissional(prof.id, !prof.ativo);
      setProfissionais((atuais) =>
        atuais.map((item) => (item.id === prof.id ? atualizado : item))
      );
      if (editando?.id === prof.id) {
        setAtivo(atualizado.ativo);
        setEditando(atualizado);
      }
      showToast(
        atualizado.ativo
          ? `${prof.nome} foi ativado(a).`
          : `${prof.nome} foi inativado(a).`
      );
    } catch (err) {
      showToast(err.message);
    }
  }

  async function handleRemover(prof) {
    try {
      await removerProfissional(prof.id);
      if (editando?.id === prof.id) {
        limparFormulario();
      }
      showToast(`Profissional "${prof.nome}" removido(a).`);
      await carregar();
    } catch (err) {
      showToast(err.message);
    }
  }

  return (
    <div className="page-stack">
      <div className="admin-grid">
        <Card
          title={
            editando ? `Editando: ${editando.nome}` : "Novo profissional"
          }
        >
          <form className="admin-form" onSubmit={handleSubmit}>
            <div>
              <label className="form-label" htmlFor="prof-nome">
                Nome completo
              </label>
              <input
                id="prof-nome"
                type="text"
                className="form-input"
                placeholder="Ex.: Dra. Ana Beatriz Lima"
                maxLength={150}
                value={nome}
                onChange={(e) => setNome(e.target.value)}
              />
            </div>

            <div>
              <label className="form-label" htmlFor="prof-doc">
                Registro profissional (CRM, CREFITO, CRFa, CRP...)
              </label>
              <input
                id="prof-doc"
                type="text"
                className="form-input"
                placeholder="Ex.: CRM-123456"
                maxLength={50}
                value={documentoRegistro}
                onChange={(e) => setDocumentoRegistro(e.target.value)}
              />
            </div>

            <div>
              <label className="form-label" htmlFor="prof-email">
                E-mail (opcional)
              </label>
              <input
                id="prof-email"
                type="email"
                className="form-input"
                placeholder="Ex.: dr.nome@clinica.dev"
                maxLength={150}
                value={emailContato}
                onChange={(e) => setEmailContato(e.target.value)}
              />
            </div>

            <div>
              <label className="form-label" htmlFor="prof-telefone">
                Telefone (opcional)
              </label>
              <input
                id="prof-telefone"
                type="tel"
                className="form-input"
                placeholder="Ex.: (81) 99999-9999"
                maxLength={30}
                value={telefone}
                onChange={(e) => setTelefone(e.target.value)}
              />
            </div>

            <div>
              <span className="form-label">
                Especialidades ({especialidadesSelecionadas.length})
              </span>

              {especialidades.length > 0 && (
                <div
                  className="chip-selector"
                  role="group"
                  aria-label="Selecionar especialidades"
                >
                  {especialidades.map((esp) => {
                    const marcada = especialidadesSelecionadas.includes(esp.id);
                    return (
                      <button
                        key={esp.id}
                        type="button"
                        aria-pressed={marcada}
                        onClick={() => toggleEspecialidade(esp.id)}
                        className={`chip-option ${
                          marcada ? "chip-option-active" : ""
                        }`}
                      >
                        <span>{marcada ? "✓" : "+"}</span>
                        <span>{esp.nome}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="admin-quick-specialty-row">
                <input
                  type="text"
                  className="form-input"
                  placeholder="Nova especialidade..."
                  maxLength={100}
                  value={espInlineProfId ? "" : novaEspForm}
                  onChange={(e) => {
                    if (espInlineProfId) setEspInlineProfId(null);
                    setNovaEspForm(e.target.value);
                  }}
                />
                <Btn
                  type="button"
                  variant="outline"
                  size="small"
                  disabled={criandoEsp || !novaEspForm.trim()}
                  onClick={() => handleCriarEspecialidadeRapida(false)}
                >
                  + Criar
                </Btn>
              </div>
            </div>

            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={ativo}
                onChange={(e) => setAtivo(e.target.checked)}
              />
              <span>
                <strong>Profissional ativo</strong>
              </span>
            </label>

            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}

            <div className="admin-form-actions">
              <Btn type="submit" disabled={submitting}>
                {submitting
                  ? "Salvando..."
                  : editando
                    ? "Salvar alterações"
                    : "Cadastrar profissional"}
              </Btn>

              {editando && (
                <Btn variant="secondary" onClick={limparFormulario}>
                  Cancelar
                </Btn>
              )}
            </div>
          </form>
        </Card>

        <Card
          title="Profissionais cadastrados"
          description={`${profissionaisFiltrados.length} profissional(is)`}
        >
          <div className="admin-filters">
            <label className="search-field">
              <span className="search-symbol" aria-hidden="true">
                ⌕
              </span>
              <input
                type="search"
                aria-label="Buscar profissional por nome"
                placeholder="Buscar por nome..."
                value={filtroNome}
                onChange={(e) => setFiltroNome(e.target.value)}
              />
            </label>

            <select
              className="form-input admin-select"
              aria-label="Filtrar por especialidade"
              value={filtroEspecialidade}
              onChange={(e) => setFiltroEspecialidade(e.target.value)}
            >
              <option value="">Todas as especialidades</option>
              {especialidades.map((esp) => (
                <option key={esp.id} value={esp.id}>
                  {esp.nome}
                </option>
              ))}
            </select>

            <select
              className="form-input admin-select"
              aria-label="Filtrar por status"
              value={filtroStatus}
              onChange={(e) => setFiltroStatus(e.target.value)}
            >
              <option value="todos">Todos os status</option>
              <option value="ativos">Apenas ativos</option>
              <option value="inativos">Apenas inativos</option>
            </select>
          </div>

          {loading ? (
            <div className="empty-state">
              <strong>Carregando profissionais...</strong>
            </div>
          ) : profissionaisFiltrados.length === 0 ? (
            <div className="empty-state">
              <span className="empty-state-icon">✚</span>
              <strong>Nenhum profissional encontrado</strong>
            </div>
          ) : (
            <div className="records-list">
              {profissionaisFiltrados.map((prof) => {
                const editandoEsp = espInlineProfId === prof.id;
                return (
                  <div key={prof.id} className="admin-prof-row-stack">
                    <article className="record-list-row">
                      <div
                        className={`patient-avatar ${
                          prof.ativo ? "avatar-mint" : "avatar-peach"
                        }`}
                        aria-hidden="true"
                      >
                        {iniciais(prof.nome)}
                      </div>

                      <div className="record-list-patient">
                        <div className="admin-title-row">
                          <strong>{prof.nome}</strong>
                          <span
                            className={`status-pill ${
                              prof.ativo
                                ? "status-confirmed"
                                : "status-cancelled"
                            }`}
                          >
                            {prof.ativo ? "Ativo" : "Inativo"}
                          </span>
                        </div>

                        <span>
                          Registro: {prof.documento_registro}
                          {prof.telefone ? ` · Tel.: ${prof.telefone}` : ""}
                          {prof.email_contato ? ` · ${prof.email_contato}` : ""}
                        </span>

                        {(prof.especialidades || []).length > 0 ? (
                          <div className="tag-list">
                            {prof.especialidades.map((esp) => (
                              <span key={esp.id} className="specialty-tag">
                                {esp.nome}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <small>Sem especialidade</small>
                        )}
                      </div>

                      <div className="admin-row-actions">
                        <Btn
                          variant={editandoEsp ? "primary" : "outline"}
                          size="small"
                          onClick={() => abrirEdicaoEspecialidadesInline(prof)}
                        >
                          ✦ Especialidades
                        </Btn>

                        <Btn
                          variant="outline"
                          size="small"
                          onClick={() => iniciarEdicao(prof)}
                        >
                          Editar
                        </Btn>

                        <Btn
                          variant={prof.ativo ? "danger" : "primary"}
                          size="small"
                          onClick={() => handleAlternarStatus(prof)}
                        >
                          {prof.ativo ? "Inativar" : "Ativar"}
                        </Btn>

                        <Btn
                          variant="ghost"
                          size="small"
                          onClick={() => handleRemover(prof)}
                        >
                          Excluir
                        </Btn>
                      </div>
                    </article>

                    {editandoEsp && (
                      <div className="admin-inline-specialties-panel">
                        <div className="admin-inline-specialties-header">
                          <strong>Especialidades de {prof.nome}</strong>
                          <div className="admin-inline-specialties-actions">
                            <Btn
                              size="small"
                              disabled={salvandoEspInline}
                              onClick={() =>
                                handleSalvarEspecialidadesInline(prof)
                              }
                            >
                              {salvandoEspInline ? "Salvando..." : "Salvar"}
                            </Btn>
                            <Btn
                              variant="secondary"
                              size="small"
                              onClick={() => setEspInlineProfId(null)}
                            >
                              Cancelar
                            </Btn>
                          </div>
                        </div>

                        <div className="chip-selector">
                          {especialidades.map((esp) => {
                            const marcada = espInlineIds.includes(esp.id);
                            return (
                              <button
                                key={esp.id}
                                type="button"
                                aria-pressed={marcada}
                                onClick={() =>
                                  toggleEspecialidadeInline(esp.id)
                                }
                                className={`chip-option ${
                                  marcada ? "chip-option-active" : ""
                                }`}
                              >
                                <span>{marcada ? "✓" : "+"}</span>
                                <span>{esp.nome}</span>
                              </button>
                            );
                          })}
                        </div>

                        <div className="admin-quick-specialty-row">
                          <input
                            type="text"
                            className="form-input"
                            placeholder="Adicionar nova especialidade..."
                            maxLength={100}
                            value={novaEspForm}
                            onChange={(e) => setNovaEspForm(e.target.value)}
                          />
                          <Btn
                            type="button"
                            variant="outline"
                            size="small"
                            disabled={criandoEsp || !novaEspForm.trim()}
                            onClick={() =>
                              handleCriarEspecialidadeRapida(true)
                            }
                          >
                            + Criar
                          </Btn>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
