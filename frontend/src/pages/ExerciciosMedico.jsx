import { useEffect, useMemo, useState } from "react";
import Card from "../components/Card.jsx";
import Btn from "../components/Btn.jsx";
import { useToast } from "../components/ToastProvider.jsx";
import {
  atualizarPrescricao,
  criarExercicio,
  listarCatalogo,
  listarPrescricoes,
  prescreverExercicio,
} from "../services/exercicios.js";

const FORM_INICIAL = { nome: "", descricao: "", link_video: "" };
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default function ExerciciosMedico() {
  const { showToast } = useToast();
  const [catalogo, setCatalogo] = useState([]);
  const [prescricoes, setPrescricoes] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [form, setForm] = useState(FORM_INICIAL);
  const [pacienteId, setPacienteId] = useState("");
  const [frequencia, setFrequencia] = useState("");
  const [exercicioSelecionado, setExercicioSelecionado] = useState(null);
  const [busca, setBusca] = useState("");
  const [filtroPacienteId, setFiltroPacienteId] = useState("");
  const [buscandoPrescricoes, setBuscandoPrescricoes] = useState(false);

  async function carregarCatalogo() {
    setCarregando(true);
    try {
      setCatalogo(await listarCatalogo());
    } catch (error) {
      showToast(error.message || "Não foi possível carregar o catálogo.");
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    carregarCatalogo();
  }, []);

  async function salvarExercicio(event) {
    event.preventDefault();
    setSalvando(true);
    try {
      await criarExercicio({
        nome: form.nome.trim(),
        descricao: form.descricao.trim(),
        link_video: form.link_video.trim() || null,
      });
      setForm(FORM_INICIAL);
      showToast("Exercício adicionado ao catálogo.");
      await carregarCatalogo();
    } catch (error) {
      showToast(error.message || "Erro ao cadastrar o exercício.");
    } finally {
      setSalvando(false);
    }
  }

  async function salvarPrescricao(event) {
    event.preventDefault();
    if (!exercicioSelecionado) return;
    if (!UUID_REGEX.test(pacienteId.trim())) {
      showToast("Informe um UUID válido para o cadastro do paciente.");
      return;
    }

    setSalvando(true);
    try {
      await prescreverExercicio({
        paciente_id: pacienteId.trim(),
        exercicio_id: exercicioSelecionado.id,
        frequencia: frequencia.trim(),
      });
      setFiltroPacienteId(pacienteId.trim());
      setExercicioSelecionado(null);
      setFrequencia("");
      setPacienteId("");
      showToast("Exercício prescrito com sucesso.");
      await carregarPrescricoes(pacienteId.trim());
    } catch (error) {
      showToast(error.message || "Erro ao prescrever o exercício.");
    } finally {
      setSalvando(false);
    }
  }

  async function carregarPrescricoes(id = filtroPacienteId) {
    if (!UUID_REGEX.test(id.trim())) {
      showToast("Informe um UUID válido para buscar as prescrições.");
      return;
    }
    setBuscandoPrescricoes(true);
    try {
      const resultado = await listarPrescricoes(id.trim());
      setFiltroPacienteId(id.trim());
      setPrescricoes(resultado);
    } catch (error) {
      showToast(error.message || "Não foi possível carregar as prescrições.");
    } finally {
      setBuscandoPrescricoes(false);
    }
  }

  async function alternarStatusPrescricao(prescricao) {
    try {
      const atualizada = await atualizarPrescricao(prescricao.id, {
        ativa: !prescricao.ativa,
      });
      setPrescricoes((atuais) =>
        atuais.map((item) => (item.id === atualizada.id ? atualizada : item))
      );
      showToast(
        atualizada.ativa
          ? "Prescrição reativada."
          : "Prescrição inativada."
      );
    } catch (error) {
      showToast(error.message || "Não foi possível atualizar a prescrição.");
    }
  }

  const catalogoFiltrado = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return catalogo.filter(
      (item) =>
        !termo ||
        item.nome.toLowerCase().includes(termo) ||
        item.descricao.toLowerCase().includes(termo)
    );
  }, [catalogo, busca]);

  return (
    <main className="patient-admin page-stack">
      <section className="card patient-form-card">
        <header className="patient-card-top">
          <div className="patient-card-top-left">
            <span className="patient-card-icon" aria-hidden="true">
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
            </span>
            <div>
              <h2 className="card-title">Adicionar exercício ao catálogo</h2>
            </div>
          </div>
        </header>

        <form className="patient-structured-form" onSubmit={salvarExercicio}>
          <div className="patient-grid">
            <label className="patient-field patient-span-2">
              <span>
                Nome do exercício <abbr title="Obrigatório">*</abbr>
              </span>
              <input
                required
                maxLength={100}
                value={form.nome}
                onChange={(event) =>
                  setForm({ ...form, nome: event.target.value })
                }
              />
            </label>

            <label className="patient-field patient-span-2">
              <span>
                Descrição e instruções <abbr title="Obrigatório">*</abbr>
              </span>
              <textarea
                required
                maxLength={5000}
                rows={4}
                value={form.descricao}
                onChange={(event) =>
                  setForm({ ...form, descricao: event.target.value })
                }
              />
            </label>

            <label className="patient-field patient-span-2">
              <span>Link de vídeo demonstrativo (opcional)</span>
              <input
                type="url"
                maxLength={255}
                placeholder="https://..."
                value={form.link_video}
                onChange={(event) =>
                  setForm({ ...form, link_video: event.target.value })
                }
              />
            </label>
          </div>

          <div className="patient-form-footer">
            <span className="patient-required-hint">
              Campos marcados com <strong>*</strong> são obrigatórios
            </span>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={salvando}
            >
              {salvando ? "Salvando..." : "Adicionar ao catálogo"}
            </button>
          </div>
        </form>
      </section>

      <Card>
        <div className="records-directory-header">
          <div className="records-directory-title-group">
            <h3 className="card-title">Catálogo de exercícios</h3>
            <span className="records-count-badge">
              {catalogoFiltrado.length} exercício(s)
            </span>
          </div>
          <label className="search-field records-search-field">
            <span className="search-symbol" aria-hidden="true">
              ⌕
            </span>
            <input
              type="search"
              aria-label="Buscar exercício"
              placeholder="Buscar por nome ou descrição..."
              value={busca}
              onChange={(event) => setBusca(event.target.value)}
            />
          </label>
        </div>

        {carregando ? (
          <p className="receitas-feedback" role="status">
            Carregando catálogo...
          </p>
        ) : catalogoFiltrado.length === 0 ? (
          <div className="empty-state">
            <strong>Nenhum exercício encontrado</strong>
            <p>Adicione um exercício ao catálogo ou ajuste a busca.</p>
          </div>
        ) : (
          <div className="patient-records-grid">
            {catalogoFiltrado.map((exercicio) => (
              <article className="patient-record-card" key={exercicio.id}>
                <div className="patient-record-card-main">
                  <div className="patient-record-info">
                    <strong>{exercicio.nome}</strong>
                    <p>{exercicio.descricao}</p>
                  </div>
                </div>
                <div className="patient-record-card-action">
                  {exercicio.link_video && (
                    <a
                      href={exercicio.link_video}
                      target="_blank"
                      rel="noreferrer"
                      className="btn btn-sm btn-secondary"
                    >
                      Ver vídeo ↗
                    </a>
                  )}
                  <Btn
                    variant="outline"
                    size="sm"
                    onClick={() => setExercicioSelecionado(exercicio)}
                  >
                    Prescrever
                  </Btn>
                </div>
              </article>
            ))}
          </div>
        )}
      </Card>

      {exercicioSelecionado && (
        <section className="card patient-form-card">
          <header className="patient-card-top">
            <div>
              <h3 className="card-title">
                Prescrever: {exercicioSelecionado.nome}
              </h3>
            </div>
            <Btn
              variant="secondary"
              onClick={() => setExercicioSelecionado(null)}
            >
              Cancelar
            </Btn>
          </header>
          <form className="patient-structured-form" onSubmit={salvarPrescricao}>
            <div className="patient-grid">
              <label className="patient-field patient-span-2">
                <span>
                  UUID do cadastro do paciente{" "}
                  <abbr title="Obrigatório">*</abbr>
                </span>
                <input
                  required
                  value={pacienteId}
                  onChange={(event) => setPacienteId(event.target.value)}
                  placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                />
              </label>
              <label className="patient-field patient-span-2">
                <span>
                  Frequência <abbr title="Obrigatório">*</abbr>
                </span>
                <input
                  required
                  maxLength={100}
                  value={frequencia}
                  onChange={(event) => setFrequencia(event.target.value)}
                  placeholder="Ex.: 3x por semana"
                />
              </label>
            </div>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={salvando}
            >
              {salvando ? "Salvando..." : "Confirmar prescrição"}
            </button>
          </form>
        </section>
      )}

      <Card
        title="Prescrições do paciente"
        description="Consulte ou altere o estado das prescrições pelo UUID do cadastro."
      >
        <form
          className="patient-form-buttons"
          onSubmit={(event) => {
            event.preventDefault();
            carregarPrescricoes();
          }}
        >
          <label className="patient-field">
            <span>UUID do cadastro do paciente</span>
            <input
              required
              value={filtroPacienteId}
              onChange={(event) => setFiltroPacienteId(event.target.value)}
              placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
            />
          </label>
          <button
            type="submit"
            className="btn btn-secondary"
            disabled={buscandoPrescricoes}
          >
            {buscandoPrescricoes ? "Buscando..." : "Buscar prescrições"}
          </button>
        </form>

        {prescricoes.length > 0 && (
          <div className="patient-records-grid">
            {prescricoes.map((prescricao) => (
              <article className="patient-record-card" key={prescricao.id}>
                <div className="patient-record-card-main">
                  <div className="patient-record-info">
                    <strong>{prescricao.exercicio.nome}</strong>
                    <p>{prescricao.exercicio.descricao}</p>
                    <small>Frequência: {prescricao.frequencia}</small>
                  </div>
                </div>
                <div className="patient-record-card-action">
                  <span>{prescricao.ativa ? "Ativa" : "Inativa"}</span>
                  <Btn
                    variant="outline"
                    size="sm"
                    onClick={() => alternarStatusPrescricao(prescricao)}
                  >
                    {prescricao.ativa ? "Inativar" : "Reativar"}
                  </Btn>
                </div>
              </article>
            ))}
          </div>
        )}
      </Card>
    </main>
  );
}
