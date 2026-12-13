import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Btn from "../components/Btn.jsx";
import SearchableCombobox, {
  iniciaisDeNome,
  normalizarTextoBusca,
} from "../components/SearchableCombobox.jsx";
import { useToast } from "../components/ToastProvider.jsx";
import { API_URL } from "../config/env.js";
import {
  atualizarPrescricao,
  criarExercicio,
  listarCatalogo,
  listarPrescricoes,
  listarRealizacoes,
  prescreverExercicio,
  removerPrescricao,
} from "../services/exercicios.js";
import {
  garantirSessaoValida,
  lerPayload,
  obterToken,
  removerToken,
} from "../utils/auth.js";

const FORM_NOVO_INICIAL = {
  nome: "",
  frequencia: "2x ao dia",
  link_video: "",
  descricao: "",
};

function formatarCpf(cpf = "") {
  const digitos = String(cpf || "").replace(/\D/g, "");
  if (digitos.length !== 11) return "";
  return digitos.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
}

function normalizarEspecialidade(valor = "") {
  return String(valor || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

function obterNomePaciente(pac) {
  return String(pac?.nome_completo || pac?.nome || "").trim();
}

function realizadoHoje(registros = []) {
  const agora = new Date();
  const chaveHoje = [
    agora.getFullYear(),
    String(agora.getMonth() + 1).padStart(2, "0"),
    String(agora.getDate()).padStart(2, "0"),
  ].join("-");

  return registros.some((r) => {
    const dt = new Date(r.realizado_em);
    if (Number.isNaN(dt.getTime())) return false;
    const chave = [
      dt.getFullYear(),
      String(dt.getMonth() + 1).padStart(2, "0"),
      String(dt.getDate()).padStart(2, "0"),
    ].join("-");
    return chave === chaveHoje;
  });
}

async function fetchPacientesComSessao(url) {
  let token = obterToken() || (await garantirSessaoValida());
  let resp = await fetch(url, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (resp.status === 401) {
    removerToken();
    token = await garantirSessaoValida();
    if (token) {
      resp = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
      });
    }
  }
  return resp;
}

function DescricaoClampeada({ texto }) {
  const [expandido, setExpandido] = useState(false);
  const [transborda, setTransborda] = useState(false);
  const ref = useRef(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;

    function medir() {
      if (!ref.current || expandido) return;
      setTransborda(ref.current.scrollHeight > ref.current.clientHeight + 1);
    }

    medir();

    if (typeof ResizeObserver !== "undefined") {
      const obs = new ResizeObserver(medir);
      obs.observe(el);
      return () => obs.disconnect();
    }
    window.addEventListener("resize", medir);
    return () => window.removeEventListener("resize", medir);
  }, [texto, expandido]);

  if (!texto) return null;

  return (
    <div className="ex-desc-wrap">
      <p
        ref={ref}
        className={`ex-item-desc ${expandido ? "ex-item-desc-expanded" : ""}`}
      >
        {texto}
      </p>
      {(transborda || expandido) && (
        <button
          type="button"
          className="ex-link-btn ex-readmore-btn"
          onClick={() => setExpandido((v) => !v)}
        >
          {expandido ? "Mostrar menos" : "Ver instruções"}
        </button>
      )}
    </div>
  );
}

export default function ExerciciosMedico() {
  const { showToast } = useToast();

  const medicoAtualId = useMemo(() => {
    const token = obterToken();
    const sub = token ? lerPayload(token)?.sub : null;
    return sub ? String(sub).toLowerCase() : null;
  }, []);

  const [especialidadesProfissional, setEspecialidadesProfissional] = useState([]);

  useEffect(() => {
    if (!medicoAtualId) return;
    let ativo = true;

    async function carregarEspecialidades() {
      try {
        const resp = await fetchPacientesComSessao(`${API_URL}/profissionais`);
        if (!resp.ok || !ativo) return;
        const lista = await resp.json();
        if (!Array.isArray(lista) || !ativo) return;

        const prof = lista.find(
          (item) => String(item?.usuario_id || "").toLowerCase() === medicoAtualId
        );
        const nomes = (prof?.especialidades || [])
          .map((esp) => (typeof esp === "string" ? esp : esp?.nome))
          .filter(Boolean)
          .map((n) => String(n).trim());

        setEspecialidadesProfissional(nomes);
      } catch {
        // Mantém fallback sem bloquear a tela
      }
    }

    carregarEspecialidades();
    return () => {
      ativo = false;
    };
  }, [medicoAtualId]);

  const especialidadesPermitidasSet = useMemo(() => {
    return new Set(
      especialidadesProfissional.map(normalizarEspecialidade).filter(Boolean)
    );
  }, [especialidadesProfissional]);

  // Seleção de paciente (ponto de partida da tela)
  const [pacientes, setPacientes] = useState([]);
  const [termoBuscaPaciente, setTermoBuscaPaciente] = useState("");
  const [buscandoPacientes, setBuscandoPacientes] = useState(false);
  const [pacienteSelecionadoId, setPacienteSelecionadoId] = useState("");

  // Exercícios do paciente selecionado
  const [prescricoesPaciente, setPrescricoesPaciente] = useState([]);
  const [realizacoesPorPrescricao, setRealizacoesPorPrescricao] = useState({});
  const [carregandoPrescricoes, setCarregandoPrescricoes] = useState(false);
  const [filtroStatusPlano, setFiltroStatusPlano] = useState("ATIVAS");
  const [processandoPrescId, setProcessandoPrescId] = useState(null);
  const [confirmandoExclusaoId, setConfirmandoExclusaoId] = useState(null);

  // Painel recolhível para adicionar exercícios ao paciente
  const [mostrarPainelAdicionar, setMostrarPainelAdicionar] = useState(false);
  const [modoAdicao, setModoAdicao] = useState("catalogo"); // "catalogo" | "novo"
  const [catalogo, setCatalogo] = useState([]);
  const [carregandoCatalogo, setCarregandoCatalogo] = useState(false);
  const [buscaCatalogo, setBuscaCatalogo] = useState("");
  const [selecionadosMap, setSelecionadosMap] = useState({});
  const [formNovo, setFormNovo] = useState(FORM_NOVO_INICIAL);
  const [salvandoAdicao, setSalvandoAdicao] = useState(false);

  const carregarCatalogo = useCallback(async () => {
    setCarregandoCatalogo(true);
    try {
      const dados = await listarCatalogo();
      setCatalogo(Array.isArray(dados) ? dados : []);
    } catch (error) {
      showToast(error.message || "Não foi possível carregar os exercícios.");
    } finally {
      setCarregandoCatalogo(false);
    }
  }, [showToast]);

  // Carrega o catálogo sob demanda ao abrir o painel de adicionar
  useEffect(() => {
    if (mostrarPainelAdicionar && catalogo.length === 0) {
      carregarCatalogo();
    }
  }, [mostrarPainelAdicionar, catalogo.length, carregarCatalogo]);

  // Busca de pacientes por nome ou CPF
  useEffect(() => {
    let ativo = true;
    const termo = termoBuscaPaciente.trim();
    const timer = setTimeout(
      async () => {
        setBuscandoPacientes(true);
        try {
          const params = new URLSearchParams({
            ativo: "true",
            limit: "50",
            ...(termo ? { busca: termo } : {}),
          });
          const resp = await fetchPacientesComSessao(
            `${API_URL}/api/v1/pacientes?${params.toString()}`
          );
          if (!ativo || !resp.ok) return;
          const dados = await resp.json();
          const lista = Array.isArray(dados)
            ? dados
            : Array.isArray(dados?.items)
              ? dados.items
              : [];
          const validos = lista.filter((p) => p?.ativo !== false && p?.id);
          setPacientes((prev) => {
            const mapa = new Map();
            for (const item of [...validos, ...prev]) {
              if (item?.id) mapa.set(String(item.id), item);
            }
            return Array.from(mapa.values());
          });
        } catch {
          /* mantém cache */
        } finally {
          if (ativo) setBuscandoPacientes(false);
        }
      },
      termo ? 200 : 0
    );

    return () => {
      ativo = false;
      clearTimeout(timer);
    };
  }, [termoBuscaPaciente]);

  const carregarPlanoPaciente = useCallback(
    async (pacId) => {
      if (!pacId) {
        setPrescricoesPaciente([]);
        setRealizacoesPorPrescricao({});
        return;
      }
      setCarregandoPrescricoes(true);
      try {
        const lista = await listarPrescricoes(pacId, { apenasAtivas: false });
        const prescs = Array.isArray(lista) ? lista : [];
        setPrescricoesPaciente(prescs);

        const pares = await Promise.all(
          prescs.map(async (p) => {
            try {
              const regs = await listarRealizacoes(p.id);
              return [p.id, Array.isArray(regs) ? regs : []];
            } catch {
              return [p.id, []];
            }
          })
        );
        setRealizacoesPorPrescricao(Object.fromEntries(pares));
      } catch (error) {
        showToast(
          error.message || "Não foi possível carregar os exercícios do paciente."
        );
      } finally {
        setCarregandoPrescricoes(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    setConfirmandoExclusaoId(null);
    setSelecionadosMap({});
    if (!pacienteSelecionadoId) {
      setMostrarPainelAdicionar(false);
    }
    carregarPlanoPaciente(pacienteSelecionadoId);
  }, [pacienteSelecionadoId, carregarPlanoPaciente]);

  const opcoesPacientes = useMemo(() => {
    const termo = normalizarTextoBusca(termoBuscaPaciente);
    const digitos = termoBuscaPaciente.replace(/\D/g, "");

    return pacientes
      .filter((pac) => {
        if (!termo && !digitos) return true;
        const nome = normalizarTextoBusca(obterNomePaciente(pac));
        const cpf = String(pac?.cpf || "").replace(/\D/g, "");
        const email = normalizarTextoBusca(pac?.email || "");
        return (
          (termo && (nome.includes(termo) || email.includes(termo))) ||
          (digitos && cpf.includes(digitos))
        );
      })
      .sort((a, b) =>
        obterNomePaciente(a).localeCompare(obterNomePaciente(b), "pt-BR")
      )
      .slice(0, 30)
      .map((pac) => {
        const nome = obterNomePaciente(pac);
        const cpfFmt = formatarCpf(pac?.cpf);
        return {
          value: String(pac.id),
          label: nome,
          initials: iniciaisDeNome(nome),
          badge: cpfFmt || "",
          subtitle: cpfFmt ? `CPF ${cpfFmt}` : pac?.email || "",
        };
      });
  }, [pacientes, termoBuscaPaciente]);

  const pacienteAtualObj = useMemo(
    () =>
      pacientes.find((p) => String(p.id) === String(pacienteSelecionadoId)) ||
      null,
    [pacientes, pacienteSelecionadoId]
  );

  const opcaoPacienteSelecionado = useMemo(() => {
    if (!pacienteSelecionadoId) return null;
    const daLista = opcoesPacientes.find(
      (o) => String(o.value) === String(pacienteSelecionadoId)
    );
    if (daLista) return daLista;
    if (!pacienteAtualObj) return null;
    const nome = obterNomePaciente(pacienteAtualObj);
    const cpfFmt = formatarCpf(pacienteAtualObj?.cpf);
    return {
      value: String(pacienteAtualObj.id),
      label: nome,
      initials: iniciaisDeNome(nome),
      badge: cpfFmt || "",
    };
  }, [pacienteSelecionadoId, opcoesPacientes, pacienteAtualObj]);

  const exerciciosAtivosNoPaciente = useMemo(() => {
    const setIds = new Set();
    for (const p of prescricoesPaciente) {
      if (p.ativa && p.exercicio?.id) {
        setIds.add(String(p.exercicio.id));
      }
    }
    return setIds;
  }, [prescricoesPaciente]);

  // Busca rápida no catálogo dentro do modal/painel de adicionar (filtrada por especialidade)
  const resultadosBuscaCatalogo = useMemo(() => {
    const termo = normalizarTextoBusca(buscaCatalogo);
    return catalogo
      .filter((item) => {
        const espItem = normalizarEspecialidade(item?.especialidade);
        if (especialidadesPermitidasSet.size > 0) {
          if (!espItem || !especialidadesPermitidasSet.has(espItem)) return false;
        }
        if (!termo) return true;
        return normalizarTextoBusca(
          `${item.nome} ${item.descricao} ${item.especialidade || ""}`
        ).includes(termo);
      })
      .slice(0, 30);
  }, [catalogo, buscaCatalogo, especialidadesPermitidasSet]);

  const itensSelecionados = useMemo(
    () => Object.values(selecionadosMap),
    [selecionadosMap]
  );

  function alternarSelecaoExercicio(exercicio) {
    setSelecionadosMap((atual) => {
      const copia = { ...atual };
      if (copia[exercicio.id]) {
        delete copia[exercicio.id];
      } else {
        copia[exercicio.id] = {
          exercicio,
          frequencia: "2x ao dia",
        };
      }
      return copia;
    });
  }

  function atualizarFrequenciaSelecionado(exercicioId, frequencia) {
    setSelecionadosMap((atual) => {
      if (!atual[exercicioId]) return atual;
      return {
        ...atual,
        [exercicioId]: { ...atual[exercicioId], frequencia },
      };
    });
  }

  function fecharPainelAdicionar() {
    setMostrarPainelAdicionar(false);
    setSelecionadosMap({});
    setBuscaCatalogo("");
    setFormNovo(FORM_NOVO_INICIAL);
  }

  async function handleAdicionarDoCatalogo(event) {
    event.preventDefault();
    if (!pacienteSelecionadoId || itensSelecionados.length === 0) return;

    const semFreq = itensSelecionados.find((i) => !i.frequencia.trim());
    if (semFreq) {
      showToast(`Informe a frequência de "${semFreq.exercicio.nome}".`);
      return;
    }

    setSalvandoAdicao(true);
    try {
      for (const item of itensSelecionados) {
        await prescreverExercicio({
          paciente_id: pacienteSelecionadoId,
          exercicio_id: item.exercicio.id,
          frequencia: item.frequencia.trim(),
        });
      }
      const qtd = itensSelecionados.length;
      fecharPainelAdicionar();
      setFiltroStatusPlano("ATIVAS");
      showToast(
        qtd === 1
          ? "Exercício adicionado ao paciente."
          : `${qtd} exercícios adicionados ao paciente.`
      );
      await carregarPlanoPaciente(pacienteSelecionadoId);
    } catch (error) {
      showToast(error.message || "Erro ao adicionar exercício.");
    } finally {
      setSalvandoAdicao(false);
    }
  }

  async function handleCriarEAdicionarNovo(event) {
    event.preventDefault();
    if (!pacienteSelecionadoId) return;
    if (!formNovo.nome.trim() || !formNovo.frequencia.trim()) {
      return;
    }

    setSalvandoAdicao(true);
    try {
      const criado = await criarExercicio({
        nome: formNovo.nome.trim(),
        especialidade: especialidadesProfissional[0] || undefined,
        descricao: formNovo.descricao.trim(),
        link_video: formNovo.link_video.trim() || null,
      });

      await prescreverExercicio({
        paciente_id: pacienteSelecionadoId,
        exercicio_id: criado.id,
        frequencia: formNovo.frequencia.trim(),
      });

      setCatalogo((prev) =>
        [...prev, criado].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
      );
      fecharPainelAdicionar();
      setFiltroStatusPlano("ATIVAS");
      showToast(`"${criado.nome}" criado e adicionado ao paciente.`);
      await carregarPlanoPaciente(pacienteSelecionadoId);
    } catch (error) {
      showToast(error.message || "Erro ao criar e adicionar exercício.");
    } finally {
      setSalvandoAdicao(false);
    }
  }

  async function handleAlternarPausa(prescricao) {
    setProcessandoPrescId(prescricao.id);
    try {
      const atualizada = await atualizarPrescricao(prescricao.id, {
        ativa: !prescricao.ativa,
      });
      setPrescricoesPaciente((atuais) =>
        atuais.map((item) => (item.id === atualizada.id ? atualizada : item))
      );
      showToast(
        atualizada.ativa ? "Exercício reativado." : "Exercício pausado."
      );
    } catch (error) {
      showToast(error.message || "Não foi possível alterar o status.");
    } finally {
      setProcessandoPrescId(null);
    }
  }

  async function handleExcluirPrescricao(prescricao) {
    setProcessandoPrescId(prescricao.id);
    try {
      await removerPrescricao(prescricao.id);
      setPrescricoesPaciente((atuais) =>
        atuais.filter((item) => item.id !== prescricao.id)
      );
      setConfirmandoExclusaoId(null);
      showToast("Exercício removido do paciente.");
    } catch (error) {
      showToast(error.message || "Não foi possível excluir o exercício.");
    } finally {
      setProcessandoPrescId(null);
    }
  }

  const contadoresPlano = useMemo(() => {
    let ativas = 0;
    let inativas = 0;
    for (const p of prescricoesPaciente) {
      if (p.ativa) ativas += 1;
      else inativas += 1;
    }
    return { ativas, inativas };
  }, [prescricoesPaciente]);

  const prescricoesFiltradas = useMemo(() => {
    return prescricoesPaciente.filter((p) =>
      filtroStatusPlano === "ATIVAS" ? p.ativa : !p.ativa
    );
  }, [prescricoesPaciente, filtroStatusPlano]);

  return (
    <main className="page-stack ex-med-page">
      {/* ESTADO INICIAL: BUSCA CENTRALIZADA E LIMPA */}
      {!pacienteSelecionadoId ? (
        <section className="card ex-centered-search-card">
          <span className="ex-centered-search-icon" aria-hidden="true">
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
          </span>
          <h3>Buscar paciente</h3>
          <div className="ex-centered-combobox-wrap">
            <SearchableCombobox
              id="exercicios-paciente-combobox"
              placeholder="Digite o nome ou CPF do paciente..."
              value={pacienteSelecionadoId}
              options={opcoesPacientes}
              selectedOption={opcaoPacienteSelecionado}
              searching={buscandoPacientes}
              hintText="Nome ou CPF"
              emptyMessage="Nenhum paciente encontrado."
              onSearchChange={setTermoBuscaPaciente}
              onSelect={(novoId) => setPacienteSelecionadoId(novoId)}
            />
          </div>
        </section>
      ) : (
        /* BARRA COMPACTA QUANDO HÁ PACIENTE SELECIONADO */
        <section className="card ex-patient-bar">
          <div className="ex-patient-bar-field">
            <span className="ex-bar-label">Paciente</span>
            <div className="ex-patient-combobox-wrap">
              <SearchableCombobox
                id="exercicios-paciente-combobox"
                placeholder="Buscar paciente por nome ou CPF..."
                value={pacienteSelecionadoId}
                options={opcoesPacientes}
                selectedOption={opcaoPacienteSelecionado}
                searching={buscandoPacientes}
                hintText="Nome ou CPF"
                emptyMessage="Nenhum paciente encontrado."
                onSearchChange={setTermoBuscaPaciente}
                onSelect={(novoId) => setPacienteSelecionadoId(novoId)}
              />
            </div>
          </div>

          <Btn
            variant={mostrarPainelAdicionar ? "secondary" : "primary"}
            onClick={() =>
              mostrarPainelAdicionar
                ? fecharPainelAdicionar()
                : setMostrarPainelAdicionar(true)
            }
          >
            {mostrarPainelAdicionar ? "Fechar" : "+ Adicionar exercício"}
          </Btn>
        </section>
      )}

      {/* PAINEL RECOLHÍVEL PARA ADICIONAR 1 OU MAIS EXERCÍCIOS AO PACIENTE */}
      {pacienteSelecionadoId && mostrarPainelAdicionar && (
        <section className="card ex-add-drawer">
          <div className="ex-add-drawer-head">
            <h3 className="card-title">Adicionar exercício</h3>

            <div className="ex-status-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={modoAdicao === "catalogo"}
                className={modoAdicao === "catalogo" ? "active" : ""}
                onClick={() => setModoAdicao("catalogo")}
              >
                Escolher existentes
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={modoAdicao === "novo"}
                className={modoAdicao === "novo" ? "active" : ""}
                onClick={() => setModoAdicao("novo")}
              >
                Criar novo
              </button>
            </div>
          </div>

          {modoAdicao === "catalogo" ? (
            <form className="ex-add-catalog-flow" onSubmit={handleAdicionarDoCatalogo}>
              <label className="search-field ex-picker-search">
                <span className="search-symbol" aria-hidden="true">
                  ⌕
                </span>
                <input
                  type="search"
                  aria-label="Buscar exercício para adicionar"
                  placeholder="Buscar exercício pelo nome ou instrução..."
                  value={buscaCatalogo}
                  onChange={(e) => setBuscaCatalogo(e.target.value)}
                />
                {buscaCatalogo && (
                  <button
                    type="button"
                    className="ex-clear-input-btn"
                    onClick={() => setBuscaCatalogo("")}
                    aria-label="Limpar busca"
                  >
                    ✕
                  </button>
                )}
              </label>

              <div className="ex-picker-results">
                {carregandoCatalogo ? (
                  <p className="ex-quiet-empty">Carregando exercícios...</p>
                ) : resultadosBuscaCatalogo.length === 0 ? (
                  <p className="ex-quiet-empty">
                    Nenhum exercício encontrado. Use a aba &quot;Criar novo&quot; para
                    cadastrar.
                  </p>
                ) : (
                  resultadosBuscaCatalogo.map((ex) => {
                    const marcado = Boolean(selecionadosMap[ex.id]);
                    const jaAtivo = exerciciosAtivosNoPaciente.has(String(ex.id));

                    return (
                      <div
                        key={ex.id}
                        className={`ex-picker-row ${
                          marcado ? "ex-picker-row-selected" : ""
                        }`}
                        onClick={() => alternarSelecaoExercicio(ex)}
                      >
                        <div className="ex-picker-row-info">
                          <div className="ex-item-title-group">
                            <strong>{ex.nome}</strong>
                            {jaAtivo && (
                              <span className="ex-prescribed-badge">
                                Já ativo
                              </span>
                            )}
                          </div>
                          <small>{ex.descricao}</small>
                        </div>

                        <button
                          type="button"
                          className={`ex-select-action-btn ${
                            marcado ? "selected" : ""
                          }`}
                          onClick={(e) => {
                            e.stopPropagation();
                            alternarSelecaoExercicio(ex);
                          }}
                        >
                          {marcado ? "✓ Selecionado" : "+ Selecionar"}
                        </button>
                      </div>
                    );
                  })
                )}
              </div>

              {itensSelecionados.length > 0 && (
                <div className="ex-selected-batch">
                  <span className="ex-batch-label">
                    Selecionados ({itensSelecionados.length}) — defina a
                    frequência:
                  </span>
                  <div className="ex-batch-rows">
                    {itensSelecionados.map(({ exercicio, frequencia }) => (
                      <div className="ex-batch-row" key={exercicio.id}>
                        <strong>{exercicio.nome}</strong>
                        <input
                          type="text"
                          required
                          maxLength={100}
                          placeholder="Frequência (ex.: 2x ao dia)"
                          value={frequencia}
                          onChange={(e) =>
                            atualizarFrequenciaSelecionado(
                              exercicio.id,
                              e.target.value
                            )
                          }
                        />
                        <button
                          type="button"
                          className="ex-tray-remove"
                          onClick={() => alternarSelecaoExercicio(exercicio)}
                          title="Remover"
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="ex-new-form-actions">
                <Btn
                  variant="secondary"
                  size="sm"
                  onClick={fecharPainelAdicionar}
                >
                  Cancelar
                </Btn>
                <Btn
                  type="submit"
                  size="sm"
                  disabled={salvandoAdicao || itensSelecionados.length === 0}
                >
                  {salvandoAdicao
                    ? "Adicionando..."
                    : itensSelecionados.length > 1
                      ? `Adicionar (${itensSelecionados.length})`
                      : "Adicionar"}
                </Btn>
              </div>
            </form>
          ) : (
            <form className="ex-new-form" onSubmit={handleCriarEAdicionarNovo}>
              <div className="ex-new-form-grid">
                <label className="patient-field">
                  <span>Nome *</span>
                  <input
                    required
                    maxLength={100}
                    placeholder="Ex.: Mobilização cervical ativa"
                    value={formNovo.nome}
                    onChange={(e) =>
                      setFormNovo({ ...formNovo, nome: e.target.value })
                    }
                  />
                </label>

                <label className="patient-field">
                  <span>Frequência *</span>
                  <input
                    required
                    maxLength={100}
                    placeholder="Ex.: Diariamente · 2x ao dia"
                    value={formNovo.frequencia}
                    onChange={(e) =>
                      setFormNovo({ ...formNovo, frequencia: e.target.value })
                    }
                  />
                </label>

                <label className="patient-field ex-span-full">
                  <span>Link de vídeo (opcional)</span>
                  <input
                    type="url"
                    maxLength={255}
                    placeholder="https://..."
                    value={formNovo.link_video}
                    onChange={(e) =>
                      setFormNovo({ ...formNovo, link_video: e.target.value })
                    }
                  />
                </label>

                <label className="patient-field ex-span-full">
                  <span>Instruções (opcional)</span>
                  <textarea
                    maxLength={5000}
                    rows={3}
                    placeholder="Como executar o exercício..."
                    value={formNovo.descricao}
                    onChange={(e) =>
                      setFormNovo({ ...formNovo, descricao: e.target.value })
                    }
                  />
                </label>
              </div>

              <div className="ex-new-form-actions">
                <Btn
                  variant="secondary"
                  size="sm"
                  onClick={fecharPainelAdicionar}
                >
                  Cancelar
                </Btn>
                <Btn type="submit" size="sm" disabled={salvandoAdicao}>
                  {salvandoAdicao ? "Salvando..." : "Criar e adicionar"}
                </Btn>
              </div>
            </form>
          )}
        </section>
      )}

      {/* LISTA DE EXERCÍCIOS DO PACIENTE SELECIONADO */}
      {pacienteSelecionadoId && (
        <section className="card ex-patient-plan-card">
          <div className="ex-plan-header">
            <h2 className="card-title">
              Exercícios de {opcaoPacienteSelecionado?.label || "Paciente"}
            </h2>

            <div className="ex-status-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={filtroStatusPlano === "ATIVAS"}
                className={filtroStatusPlano === "ATIVAS" ? "active" : ""}
                onClick={() => setFiltroStatusPlano("ATIVAS")}
              >
                Ativos ({contadoresPlano.ativas})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={filtroStatusPlano === "INATIVAS"}
                className={filtroStatusPlano === "INATIVAS" ? "active" : ""}
                onClick={() => setFiltroStatusPlano("INATIVAS")}
              >
                Pausados ({contadoresPlano.inativas})
              </button>
            </div>
          </div>

          {carregandoPrescricoes ? (
            <div className="ex-empty-box" role="status">
              <span>Carregando...</span>
            </div>
          ) : prescricoesFiltradas.length === 0 ? (
            <div className="ex-empty-box">
              <span>
                {filtroStatusPlano === "ATIVAS"
                  ? "Nenhum exercício ativo para este paciente."
                  : "Nenhum exercício pausado."}
              </span>
            </div>
          ) : (
            <div className="ex-plan-grid">
              {prescricoesFiltradas.map((prescricao) => {
                const regs = realizacoesPorPrescricao[prescricao.id] || [];
                const feitoHoje = realizadoHoje(regs);
                const espExercicio = normalizarEspecialidade(
                  prescricao.exercicio?.especialidade
                );
                const mesmaEspecialidade =
                  especialidadesPermitidasSet.size > 0 &&
                  (!espExercicio || especialidadesPermitidasSet.has(espExercicio));
                const podeGerenciar =
                  !medicoAtualId ||
                  String(prescricao.profissional_id || "").toLowerCase() ===
                    medicoAtualId ||
                  mesmaEspecialidade;
                const processando = processandoPrescId === prescricao.id;
                const confirmandoExclusao =
                  confirmandoExclusaoId === prescricao.id;

                return (
                  <article
                    key={prescricao.id}
                    className={`ex-plan-item ${
                      !prescricao.ativa ? "ex-plan-item-inactive" : ""
                    }`}
                  >
                    <div className="ex-plan-item-top">
                      <div className="ex-plan-item-info">
                        <strong>{prescricao.exercicio?.nome}</strong>
                        <div className="ex-plan-pills">
                          <span className="ex-plan-freq-tag">
                            {prescricao.frequencia}
                          </span>
                          {feitoHoje && (
                            <span className="ex-adherence-pill ex-adherence-done">
                              ✓ Feito hoje
                            </span>
                          )}
                          {prescricao.exercicio?.link_video && (
                            <a
                              href={prescricao.exercicio.link_video}
                              target="_blank"
                              rel="noreferrer"
                              className="ex-video-pill"
                            >
                              ▶ Vídeo ↗
                            </a>
                          )}
                        </div>
                      </div>

                      {podeGerenciar ? (
                        confirmandoExclusao ? (
                          <div className="ex-delete-confirm-inline">
                            <Btn
                              variant="danger"
                              size="sm"
                              disabled={processando}
                              onClick={() =>
                                handleExcluirPrescricao(prescricao)
                              }
                            >
                              {processando ? "..." : "Confirmar"}
                            </Btn>
                            <Btn
                              variant="secondary"
                              size="sm"
                              disabled={processando}
                              onClick={() => setConfirmandoExclusaoId(null)}
                            >
                              Cancelar
                            </Btn>
                          </div>
                        ) : (
                          <div className="ex-plan-actions">
                            <Btn
                              variant="outline"
                              size="sm"
                              disabled={processando}
                              onClick={() => handleAlternarPausa(prescricao)}
                            >
                              {prescricao.ativa ? "Pausar" : "Reativar"}
                            </Btn>

                            <Btn
                              variant="danger"
                              size="sm"
                              disabled={processando}
                              onClick={() =>
                                setConfirmandoExclusaoId(prescricao.id)
                              }
                            >
                              Excluir
                            </Btn>
                          </div>
                        )
                      ) : (
                        <small className="ex-other-prof-note">
                          Outro profissional
                        </small>
                      )}
                    </div>

                    <DescricaoClampeada
                      texto={prescricao.exercicio?.descricao}
                    />
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}
    </main>
  );
}