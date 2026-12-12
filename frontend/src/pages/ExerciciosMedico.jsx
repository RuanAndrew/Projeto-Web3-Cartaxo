import { useCallback, useEffect, useMemo, useState } from "react";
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
} from "../services/exercicios.js";
import {
  garantirSessaoValida,
  lerPayload,
  obterToken,
  removerToken,
} from "../utils/auth.js";

const FORM_INICIAL = { nome: "", descricao: "", link_video: "" };

const CATEGORIAS = [
  { id: "TODOS", label: "Todas as áreas" },
  {
    id: "CERVICAL_OMBRO",
    label: "Cervical e Ombros",
    termos: ["cervical", "pescoco", "ombro", "escapul", "trapezio", "postura"],
  },
  {
    id: "COLUNA_CORE",
    label: "Coluna e Core",
    termos: ["lombar", "coluna", "tronco", "ponte", "abdom", "core", "pelvic", "prancha"],
  },
  {
    id: "MEMBROS_SUP",
    label: "Membros Superiores",
    termos: ["punho", "mao", "cotovelo", "antebraco", "dedo", "preensao", "braco"],
  },
  {
    id: "MEMBROS_INF",
    label: "Membros Inferiores",
    termos: [
      "joelho",
      "quadril",
      "tornozelo",
      "panturrilha",
      "coxa",
      "agachamento",
      "isquiotib",
      "gluteo",
      "marcha",
      "equilibrio",
    ],
  },
  {
    id: "RESPIRATORIO_FONO",
    label: "Respiração, Voz e Fono",
    termos: [
      "respirat",
      "diafragm",
      "vocal",
      "voz",
      "lingua",
      "facial",
      "deglut",
      "orofacial",
      "sopro",
      "articul",
      "fonac",
    ],
  },
];

const FREQUENCIAS_RAPIDAS = [
  "Diariamente · 2x ao dia",
  "Diariamente · 3 séries de 10 rep.",
  "3x por semana · 3 séries de 12 rep.",
  "5x por semana · 15 minutos",
  "Em dias alternados · 2 séries de 15 rep.",
];

const OPCOES_POR_PAGINA = [8, 12, 24, 48];

function classificarExercicio(exercicio) {
  const texto = normalizarTextoBusca(
    `${exercicio?.nome || ""} ${exercicio?.descricao || ""}`
  );
  for (const cat of CATEGORIAS) {
    if (cat.id === "TODOS") continue;
    if (cat.termos?.some((t) => texto.includes(t))) {
      return cat;
    }
  }
  return { id: "GERAL", label: "Reabilitação Geral" };
}

function formatarCpf(cpf = "") {
  const digitos = String(cpf || "").replace(/\D/g, "");
  if (digitos.length !== 11) return "";
  return digitos.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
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

export default function ExerciciosMedico() {
  const { showToast } = useToast();

  const medicoAtualId = useMemo(() => {
    const token = obterToken();
    const sub = token ? lerPayload(token)?.sub : null;
    return sub ? String(sub).toLowerCase() : null;
  }, []);

  // Catálogo e filtros (escalável para 200+ itens)
  const [catalogo, setCatalogo] = useState([]);
  const [carregandoCatalogo, setCarregandoCatalogo] = useState(true);
  const [buscaCatalogo, setBuscaCatalogo] = useState("");
  const [categoriaAtiva, setCategoriaAtiva] = useState("TODOS");
  const [apenasComVideo, setApenasComVideo] = useState(false);
  const [modoVisualizacao, setModoVisualizacao] = useState("lista"); // "lista" | "grade"
  const [itensPorPagina, setItensPorPagina] = useState(8);
  const [paginaAtual, setPaginaAtual] = useState(1);
  const [expandidosIds, setExpandidosIds] = useState({});

  // Modal/painel recolhível de criação de exercício
  const [mostrarFormNovo, setMostrarFormNovo] = useState(false);
  const [formNovo, setFormNovo] = useState(FORM_INICIAL);
  const [salvandoExercicio, setSalvandoExercicio] = useState(false);

  // Busca e seleção de paciente (sem UUID manual)
  const [pacientes, setPacientes] = useState([]);
  const [termoBuscaPaciente, setTermoBuscaPaciente] = useState("");
  const [buscandoPacientes, setBuscandoPacientes] = useState(false);
  const [pacienteSelecionadoId, setPacienteSelecionadoId] = useState("");

  // Seleção múltipla para prescrição em lote (1 ou N exercícios para 1 paciente)
  const [selecionadosMap, setSelecionadosMap] = useState({});
  const [frequenciaPadrao, setFrequenciaPadrao] = useState(FREQUENCIAS_RAPIDAS[0]);
  const [salvandoPrescricao, setSalvandoPrescricao] = useState(false);

  // Prescrições atuais do paciente selecionado
  const [prescricoesPaciente, setPrescricoesPaciente] = useState([]);
  const [realizacoesPorPrescricao, setRealizacoesPorPrescricao] = useState({});
  const [carregandoPrescricoes, setCarregandoPrescricoes] = useState(false);
  const [filtroStatusPlano, setFiltroStatusPlano] = useState("ATIVAS"); // "ATIVAS" | "INATIVAS" | "TODAS"
  const [buscaPlano, setBuscaPlano] = useState("");
  const [editandoFreqId, setEditandoFreqId] = useState(null);
  const [novaFreqValor, setNovaFreqValor] = useState("");
  const [atualizandoPrescId, setAtualizandoPrescId] = useState(null);

  const carregarCatalogo = useCallback(async () => {
    setCarregandoCatalogo(true);
    try {
      const dados = await listarCatalogo();
      setCatalogo(Array.isArray(dados) ? dados : []);
    } catch (error) {
      showToast(error.message || "Não foi possível carregar o catálogo.");
    } finally {
      setCarregandoCatalogo(false);
    }
  }, [showToast]);

  useEffect(() => {
    carregarCatalogo();
  }, [carregarCatalogo]);

  // Carrega pacientes iniciais + busca sob demanda por nome ou CPF
  useEffect(() => {
    let ativo = true;
    const termo = termoBuscaPaciente.trim();
    const timer = setTimeout(async () => {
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
        /* mantém lista em cache */
      } finally {
        if (ativo) setBuscandoPacientes(false);
      }
    }, termo ? 200 : 0);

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
          error.message || "Não foi possível carregar o plano do paciente."
        );
      } finally {
        setCarregandoPrescricoes(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    carregarPlanoPaciente(pacienteSelecionadoId);
  }, [pacienteSelecionadoId, carregarPlanoPaciente]);

  // Opções para o SearchableCombobox de pacientes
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
          badge: cpfFmt ? `CPF ${cpfFmt}` : "",
          subtitle: [
            cpfFmt ? `CPF: ${cpfFmt}` : null,
            pac?.email || pac?.telefone_principal || null,
          ]
            .filter(Boolean)
            .join(" · "),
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
      badge: cpfFmt ? `CPF ${cpfFmt}` : "",
    };
  }, [pacienteSelecionadoId, opcoesPacientes, pacienteAtualObj]);

  // Mapa de exercícios já ativos para o paciente selecionado
  const exerciciosAtivosNoPaciente = useMemo(() => {
    const setIds = new Set();
    for (const p of prescricoesPaciente) {
      if (p.ativa && p.exercicio?.id) {
        setIds.add(String(p.exercicio.id));
      }
    }
    return setIds;
  }, [prescricoesPaciente]);

  // Enriquecimento do catálogo com categoria clínica inferida
  const catalogoEnriquecido = useMemo(
    () =>
      catalogo.map((item) => ({
        ...item,
        categoria: classificarExercicio(item),
      })),
    [catalogo]
  );

  const contagemPorCategoria = useMemo(() => {
    const cont = { TODOS: catalogoEnriquecido.length, GERAL: 0 };
    for (const c of CATEGORIAS) {
      if (c.id !== "TODOS") cont[c.id] = 0;
    }
    for (const ex of catalogoEnriquecido) {
      const cid = ex.categoria.id;
      cont[cid] = (cont[cid] || 0) + 1;
    }
    return cont;
  }, [catalogoEnriquecido]);

  const catalogoFiltrado = useMemo(() => {
    const termo = normalizarTextoBusca(buscaCatalogo);
    return catalogoEnriquecido.filter((item) => {
      if (apenasComVideo && !item.link_video) return false;
      if (categoriaAtiva !== "TODOS" && item.categoria.id !== categoriaAtiva) {
        return false;
      }
      if (!termo) return true;
      const alvo = normalizarTextoBusca(
        `${item.nome} ${item.descricao} ${item.categoria.label}`
      );
      return alvo.includes(termo);
    });
  }, [catalogoEnriquecido, buscaCatalogo, categoriaAtiva, apenasComVideo]);

  // Resetar para página 1 ao mudar filtros
  useEffect(() => {
    setPaginaAtual(1);
  }, [buscaCatalogo, categoriaAtiva, apenasComVideo, itensPorPagina]);

  const totalPaginas = Math.max(
    1,
    Math.ceil(catalogoFiltrado.length / itensPorPagina)
  );
  const paginaSegura = Math.min(paginaAtual, totalPaginas);

  const catalogoPaginado = useMemo(() => {
    const inicio = (paginaSegura - 1) * itensPorPagina;
    return catalogoFiltrado.slice(inicio, inicio + itensPorPagina);
  }, [catalogoFiltrado, paginaSegura, itensPorPagina]);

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
          frequencia: frequenciaPadrao,
        };
      }
      return copia;
    });
  }

  function atualizarFrequenciaItem(exercicioId, novaFrequencia) {
    setSelecionadosMap((atual) => {
      if (!atual[exercicioId]) return atual;
      return {
        ...atual,
        [exercicioId]: {
          ...atual[exercicioId],
          frequencia: novaFrequencia,
        },
      };
    });
  }

  function aplicarFrequenciaEmTodos(freq) {
    setFrequenciaPadrao(freq);
    setSelecionadosMap((atual) => {
      const entradas = Object.entries(atual);
      if (entradas.length === 0) return atual;
      const novo = {};
      for (const [id, item] of entradas) {
        novo[id] = { ...item, frequencia: freq };
      }
      return novo;
    });
  }

  function selecionarVisiveisNaPagina() {
    setSelecionadosMap((atual) => {
      const todosSelecionados = catalogoPaginado.every((ex) => Boolean(atual[ex.id]));
      const copia = { ...atual };
      if (todosSelecionados) {
        for (const ex of catalogoPaginado) {
          delete copia[ex.id];
        }
      } else {
        for (const ex of catalogoPaginado) {
          if (!copia[ex.id]) {
            copia[ex.id] = { exercicio: ex, frequencia: frequenciaPadrao };
          }
        }
      }
      return copia;
    });
  }

  async function handleSalvarNovoExercicio(event) {
    event.preventDefault();
    if (!formNovo.nome.trim() || !formNovo.descricao.trim()) return;

    setSalvandoExercicio(true);
    try {
      const criado = await criarExercicio({
        nome: formNovo.nome.trim(),
        descricao: formNovo.descricao.trim(),
        link_video: formNovo.link_video.trim() || null,
      });
      setFormNovo(FORM_INICIAL);
      setMostrarFormNovo(false);
      showToast(`Exercício "${criado.nome}" adicionado ao catálogo.`);
      await carregarCatalogo();
    } catch (error) {
      showToast(error.message || "Erro ao cadastrar o exercício.");
    } finally {
      setSalvandoExercicio(false);
    }
  }

  async function handleConfirmarPrescricaoLote(event) {
    event.preventDefault();
    if (!pacienteSelecionadoId) {
      showToast("Selecione primeiro o paciente que receberá os exercícios.");
      return;
    }
    if (itensSelecionados.length === 0) {
      showToast("Selecione pelo menos 1 exercício no catálogo ao lado.");
      return;
    }
    const semFreq = itensSelecionados.find((i) => !i.frequencia.trim());
    if (semFreq) {
      showToast(
        `Informe a frequência para "${semFreq.exercicio.nome}" antes de prescrever.`
      );
      return;
    }

    setSalvandoPrescricao(true);
    try {
      for (const item of itensSelecionados) {
        await prescreverExercicio({
          paciente_id: pacienteSelecionadoId,
          exercicio_id: item.exercicio.id,
          frequencia: item.frequencia.trim(),
        });
      }
      const qtd = itensSelecionados.length;
      const nomePac = opcaoPacienteSelecionado?.label || "o paciente";
      setSelecionadosMap({});
      setFiltroStatusPlano("ATIVAS");
      showToast(
        qtd === 1
          ? `1 exercício prescrito para ${nomePac}.`
          : `${qtd} exercícios prescritos para ${nomePac}!`
      );
      await carregarPlanoPaciente(pacienteSelecionadoId);
    } catch (error) {
      showToast(error.message || "Erro ao salvar prescrição.");
    } finally {
      setSalvandoPrescricao(false);
    }
  }

  async function handleAlternarStatusPrescricao(prescricao) {
    setAtualizandoPrescId(prescricao.id);
    try {
      const atualizada = await atualizarPrescricao(prescricao.id, {
        ativa: !prescricao.ativa,
      });
      setPrescricoesPaciente((atuais) =>
        atuais.map((item) => (item.id === atualizada.id ? atualizada : item))
      );
      showToast(
        atualizada.ativa ? "Prescrição reativada." : "Prescrição pausada."
      );
    } catch (error) {
      showToast(error.message || "Não foi possível alterar a prescrição.");
    } finally {
      setAtualizandoPrescId(null);
    }
  }

  async function handleSalvarEdicaoFrequencia(prescricao) {
    const limpa = novaFreqValor.trim();
    if (!limpa) {
      showToast("A frequência não pode ficar vazia.");
      return;
    }
    setAtualizandoPrescId(prescricao.id);
    try {
      const atualizada = await atualizarPrescricao(prescricao.id, {
        frequencia: limpa,
      });
      setPrescricoesPaciente((atuais) =>
        atuais.map((item) => (item.id === atualizada.id ? atualizada : item))
      );
      setEditandoFreqId(null);
      setNovaFreqValor("");
      showToast("Frequência atualizada com sucesso.");
    } catch (error) {
      showToast(error.message || "Não foi possível atualizar a frequência.");
    } finally {
      setAtualizandoPrescId(null);
    }
  }

  const contadoresPlano = useMemo(() => {
    let ativas = 0;
    let inativas = 0;
    for (const p of prescricoesPaciente) {
      if (p.ativa) ativas += 1;
      else inativas += 1;
    }
    return { ativas, inativas, todas: prescricoesPaciente.length };
  }, [prescricoesPaciente]);

  const prescricoesFiltradas = useMemo(() => {
    const termo = normalizarTextoBusca(buscaPlano);
    return prescricoesPaciente.filter((p) => {
      if (filtroStatusPlano === "ATIVAS" && !p.ativa) return false;
      if (filtroStatusPlano === "INATIVAS" && p.ativa) return false;
      if (!termo) return true;
      const texto = normalizarTextoBusca(
        `${p.exercicio?.nome || ""} ${p.exercicio?.descricao || ""} ${p.frequencia || ""}`
      );
      return texto.includes(termo);
    });
  }, [prescricoesPaciente, filtroStatusPlano, buscaPlano]);

  const inicioExibido =
    catalogoFiltrado.length === 0 ? 0 : (paginaSegura - 1) * itensPorPagina + 1;
  const fimExibido = Math.min(
    paginaSegura * itensPorPagina,
    catalogoFiltrado.length
  );

  const paginasVisiveis = useMemo(() => {
    const lista = [];
    const janela = 2;
    const ini = Math.max(1, paginaSegura - janela);
    const fim = Math.min(totalPaginas, paginaSegura + janela);
    for (let p = ini; p <= fim; p += 1) lista.push(p);
    return lista;
  }, [paginaSegura, totalPaginas]);

  return (
    <main className="page-stack ex-med-page">
      {/* CABEÇALHO COMPACTO COM ESTATÍSTICAS E BOTÃO RECOLHÍVEL DE NOVO EXERCÍCIO */}
      <section className="card ex-hero-bar">
        <div className="ex-hero-left">
          <span className="ex-hero-icon" aria-hidden="true">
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
            <div className="ex-hero-title-row">
              <h2 className="card-title">
                Biblioteca e Prescrição de Exercícios
              </h2>
              <span className="ex-stat-pill">
                {catalogo.length} no catálogo
              </span>
              {itensSelecionados.length > 0 && (
                <span className="ex-stat-pill ex-stat-pill-active">
                  {itensSelecionados.length} selecionado(s)
                </span>
              )}
            </div>
            <p className="card-description">
              Pesquise em centenas de exercícios, selecione um ou vários itens e
              indique o plano terapêutico diretamente para o paciente.
            </p>
          </div>
        </div>

        <div className="ex-hero-actions">
          <Btn
            variant={mostrarFormNovo ? "secondary" : "primary"}
            onClick={() => setMostrarFormNovo((v) => !v)}
          >
            {mostrarFormNovo ? "✕ Fechar cadastro" : "+ Novo exercício"}
          </Btn>
        </div>
      </section>

      {/* GAVETA RECOLHÍVEL PARA ADICIONAR EXERCÍCIO AO CATÁLOGO */}
      {mostrarFormNovo && (
        <section className="card ex-drawer-card">
          <header className="ex-drawer-header">
            <div>
              <h3 className="card-title">Cadastrar novo exercício no catálogo</h3>
              <p className="card-description">
                O exercício ficará disponível imediatamente para futuras
                prescrições clínicas.
              </p>
            </div>
          </header>

          <form className="ex-new-form" onSubmit={handleSalvarNovoExercicio}>
            <div className="ex-new-form-grid">
              <label className="patient-field">
                <span>
                  Nome do exercício <abbr title="Obrigatório">*</abbr>
                </span>
                <input
                  required
                  maxLength={100}
                  placeholder="Ex.: Mobilização cervical ativa em rotação"
                  value={formNovo.nome}
                  onChange={(e) =>
                    setFormNovo({ ...formNovo, nome: e.target.value })
                  }
                />
              </label>

              <label className="patient-field">
                <span>Link de vídeo demonstrativo (opcional)</span>
                <input
                  type="url"
                  maxLength={255}
                  placeholder="https://www.youtube.com/watch?v=..."
                  value={formNovo.link_video}
                  onChange={(e) =>
                    setFormNovo({ ...formNovo, link_video: e.target.value })
                  }
                />
              </label>

              <label className="patient-field ex-span-full">
                <span>
                  Descrição e orientações de execução{" "}
                  <abbr title="Obrigatório">*</abbr>
                </span>
                <textarea
                  required
                  maxLength={5000}
                  rows={3}
                  placeholder="Descreva postura inicial, execução passo a passo, respiração e cuidados..."
                  value={formNovo.descricao}
                  onChange={(e) =>
                    setFormNovo({ ...formNovo, descricao: e.target.value })
                  }
                />
              </label>
            </div>

            <div className="ex-new-form-footer">
              <span className="patient-required-hint">
                Campos com <strong>*</strong> são obrigatórios
              </span>
              <div className="ex-new-form-btns">
                <Btn
                  variant="secondary"
                  onClick={() => {
                    setFormNovo(FORM_INICIAL);
                    setMostrarFormNovo(false);
                  }}
                >
                  Cancelar
                </Btn>
                <Btn type="submit" disabled={salvandoExercicio}>
                  {salvandoExercicio ? "Salvando..." : "Salvar no catálogo"}
                </Btn>
              </div>
            </div>
          </form>
        </section>
      )}

      {/* ÁREA PRINCIPAL DIVIDIDA: CATÁLOGO ESCALÁVEL (ESQUERDA) + PACIENTE & PRESCRIÇÃO EM LOTE (DIREITA) */}
      <div className="ex-workspace-grid">
        {/* COLUNA ESQUERDA: CATÁLOGO PREPARADO PARA 200+ EXERCÍCIOS */}
        <section className="card ex-catalog-panel">
          <div className="ex-catalog-toolbar">
            <label className="search-field ex-catalog-search">
              <span className="search-symbol" aria-hidden="true">
                ⌕
              </span>
              <input
                type="search"
                aria-label="Pesquisar no catálogo de exercícios"
                placeholder="Pesquisar exercício por nome, região corporal ou instrução..."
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

            <div className="ex-catalog-controls">
              <button
                type="button"
                className={`ex-filter-toggle ${
                  apenasComVideo ? "ex-filter-toggle-active" : ""
                }`}
                onClick={() => setApenasComVideo((v) => !v)}
              >
                ▶ Com vídeo
              </button>

              <div
                className="ex-view-switch"
                role="group"
                aria-label="Modo de visualização"
              >
                <button
                  type="button"
                  className={modoVisualizacao === "lista" ? "active" : ""}
                  onClick={() => setModoVisualizacao("lista")}
                  title="Lista compacta (ideal para catálogos grandes)"
                >
                  ☰ Lista
                </button>
                <button
                  type="button"
                  className={modoVisualizacao === "grade" ? "active" : ""}
                  onClick={() => setModoVisualizacao("grade")}
                  title="Visualização em cartões"
                >
                  ⊞ Grade
                </button>
              </div>
            </div>
          </div>

          {/* FILTRO POR CATEGORIA / ÁREA CLÍNICA */}
          <div className="ex-category-strip" role="tablist" aria-label="Áreas clínicas">
            {CATEGORIAS.map((cat) => {
              const qtd = contagemPorCategoria[cat.id] || 0;
              const ativa = categoriaAtiva === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={ativa}
                  className={`ex-category-chip ${
                    ativa ? "ex-category-chip-active" : ""
                  }`}
                  onClick={() => setCategoriaAtiva(cat.id)}
                >
                  <span>{cat.label}</span>
                  <small>{qtd}</small>
                </button>
              );
            })}
            {contagemPorCategoria.GERAL > 0 && (
              <button
                type="button"
                role="tab"
                aria-selected={categoriaAtiva === "GERAL"}
                className={`ex-category-chip ${
                  categoriaAtiva === "GERAL" ? "ex-category-chip-active" : ""
                }`}
                onClick={() => setCategoriaAtiva("GERAL")}
              >
                <span>Reabilitação Geral</span>
                <small>{contagemPorCategoria.GERAL}</small>
              </button>
            )}
          </div>

          {/* SUBBARRA DE CONTAGEM + AÇÕES DE PÁGINA */}
          <div className="ex-catalog-subbar">
            <span>
              {catalogoFiltrado.length === 0
                ? "Nenhum exercício corresponde aos filtros"
                : `Exibindo ${inicioExibido}–${fimExibido} de ${catalogoFiltrado.length} exercício(s)`}
            </span>

            <div className="ex-catalog-subbar-right">
              {catalogoPaginado.length > 0 && (
                <button
                  type="button"
                  className="ex-link-btn"
                  onClick={selecionarVisiveisNaPagina}
                >
                  {catalogoPaginado.every((ex) => Boolean(selecionadosMap[ex.id]))
                    ? "Desmarcar página"
                    : "Selecionar página"}
                </button>
              )}

              <label className="ex-per-page-label">
                <span>Mostrar:</span>
                <select
                  value={itensPorPagina}
                  onChange={(e) => setItensPorPagina(Number(e.target.value))}
                >
                  {OPCOES_POR_PAGINA.map((qtd) => (
                    <option key={qtd} value={qtd}>
                      {qtd} / pág.
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          {/* LISTAGEM / GRADE DE EXERCÍCIOS */}
          {carregandoCatalogo ? (
            <div className="ex-empty-box" role="status">
              <strong>Carregando biblioteca de exercícios...</strong>
            </div>
          ) : catalogoPaginado.length === 0 ? (
            <div className="ex-empty-box">
              <strong>Nenhum exercício encontrado</strong>
              <p>
                Tente limpar os filtros de busca ou cadastre um novo exercício no
                botão acima.
              </p>
              {(buscaCatalogo || categoriaAtiva !== "TODOS" || apenasComVideo) && (
                <Btn
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setBuscaCatalogo("");
                    setCategoriaAtiva("TODOS");
                    setApenasComVideo(false);
                  }}
                >
                  Limpar filtros
                </Btn>
              )}
            </div>
          ) : (
            <div
              className={
                modoVisualizacao === "grade"
                  ? "ex-catalog-cards-grid"
                  : "ex-catalog-rows-list"
              }
            >
              {catalogoPaginado.map((exercicio) => {
                const selecionado = Boolean(selecionadosMap[exercicio.id]);
                const jaPrescrito = exerciciosAtivosNoPaciente.has(
                  String(exercicio.id)
                );
                const expandido = Boolean(expandidosIds[exercicio.id]);
                const textoLongo = (exercicio.descricao || "").length > 145;

                return (
                  <article
                    key={exercicio.id}
                    className={`ex-item-card ${
                      selecionado ? "ex-item-card-selected" : ""
                    }`}
                  >
                    <button
                      type="button"
                      className={`ex-check-btn ${
                        selecionado ? "ex-check-btn-checked" : ""
                      }`}
                      onClick={() => alternarSelecaoExercicio(exercicio)}
                      aria-pressed={selecionado}
                      aria-label={
                        selecionado
                          ? `Remover ${exercicio.nome} da seleção`
                          : `Selecionar ${exercicio.nome} para prescrição`
                      }
                    >
                      {selecionado ? "✓" : "+"}
                    </button>

                    <div className="ex-item-body">
                      <div className="ex-item-top">
                        <strong
                          className="ex-item-title"
                          onClick={() => alternarSelecaoExercicio(exercicio)}
                        >
                          {exercicio.nome}
                        </strong>

                        <div className="ex-item-badges">
                          <span className="ex-cat-badge">
                            {exercicio.categoria.label}
                          </span>
                          {jaPrescrito && (
                            <span className="ex-prescribed-badge">
                              ✓ Já ativo no paciente
                            </span>
                          )}
                        </div>
                      </div>

                      <p
                        className={`ex-item-desc ${
                          expandido ? "ex-item-desc-expanded" : ""
                        }`}
                      >
                        {exercicio.descricao}
                      </p>

                      <div className="ex-item-footer">
                        <div className="ex-item-links">
                          {textoLongo && (
                            <button
                              type="button"
                              className="ex-link-btn"
                              onClick={() =>
                                setExpandidosIds((prev) => ({
                                  ...prev,
                                  [exercicio.id]: !prev[exercicio.id],
                                }))
                              }
                            >
                              {expandido ? "Recolher texto" : "Ler tudo"}
                            </button>
                          )}

                          {exercicio.link_video && (
                            <a
                              href={exercicio.link_video}
                              target="_blank"
                              rel="noreferrer"
                              className="ex-video-pill"
                            >
                              ▶ Vídeo demonstrativo ↗
                            </a>
                          )}
                        </div>

                        <button
                          type="button"
                          className={`ex-select-action-btn ${
                            selecionado ? "selected" : ""
                          }`}
                          onClick={() => alternarSelecaoExercicio(exercicio)}
                        >
                          {selecionado ? "✓ Selecionado" : "+ Indicar"}
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* PAGINAÇÃO LIMPA PARA GRANDES CATÁLOGOS */}
          {totalPaginas > 1 && (
            <nav
              className="ex-pagination"
              aria-label="Paginação do catálogo de exercícios"
            >
              <button
                type="button"
                className="ex-page-btn"
                disabled={paginaSegura <= 1}
                onClick={() => setPaginaAtual((p) => Math.max(1, p - 1))}
              >
                ← Anterior
              </button>

              <div className="ex-page-numbers">
                {paginasVisiveis[0] > 1 && (
                  <>
                    <button
                      type="button"
                      className="ex-page-num"
                      onClick={() => setPaginaAtual(1)}
                    >
                      1
                    </button>
                    {paginasVisiveis[0] > 2 && (
                      <span className="ex-page-ellipsis">…</span>
                    )}
                  </>
                )}

                {paginasVisiveis.map((num) => (
                  <button
                    key={num}
                    type="button"
                    className={`ex-page-num ${
                      num === paginaSegura ? "ex-page-num-active" : ""
                    }`}
                    onClick={() => setPaginaAtual(num)}
                  >
                    {num}
                  </button>
                ))}

                {paginasVisiveis[paginasVisiveis.length - 1] < totalPaginas && (
                  <>
                    {paginasVisiveis[paginasVisiveis.length - 1] <
                      totalPaginas - 1 && (
                      <span className="ex-page-ellipsis">…</span>
                    )}
                    <button
                      type="button"
                      className="ex-page-num"
                      onClick={() => setPaginaAtual(totalPaginas)}
                    >
                      {totalPaginas}
                    </button>
                  </>
                )}
              </div>

              <button
                type="button"
                className="ex-page-btn"
                disabled={paginaSegura >= totalPaginas}
                onClick={() =>
                  setPaginaAtual((p) => Math.min(totalPaginas, p + 1))
                }
              >
                Próxima →
              </button>
            </nav>
          )}
        </section>

        {/* COLUNA DIREITA FIXA: SELEÇÃO DE PACIENTE + BANDEJA DE PRESCRIÇÃO MÚLTIPLA */}
        <aside className="ex-prescription-sidebar">
          <section className="card ex-builder-card">
            <div className="ex-step-block">
              <div className="ex-step-header">
                <span className="ex-step-badge">1</span>
                <div>
                  <h3 className="ex-step-title">Paciente</h3>
                  <small className="ex-step-sub">
                    Busque pelo nome ou CPF para consultar ou prescrever
                  </small>
                </div>
              </div>

              <SearchableCombobox
                id="exercicios-paciente-combobox"
                placeholder="Pesquisar paciente por nome ou CPF..."
                value={pacienteSelecionadoId}
                options={opcoesPacientes}
                selectedOption={opcaoPacienteSelecionado}
                searching={buscandoPacientes}
                hintText="Digite nome ou CPF do paciente"
                emptyMessage="Nenhum paciente encontrado."
                onSearchChange={setTermoBuscaPaciente}
                onSelect={(novoId) => setPacienteSelecionadoId(novoId)}
              />

              {!pacienteSelecionadoId && pacientes.length > 0 && (
                <div className="ex-quick-patients">
                  <small>Acesso rápido:</small>
                  <div className="ex-quick-patients-chips">
                    {pacientes.slice(0, 4).map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        className="ex-quick-patient-chip"
                        onClick={() => setPacienteSelecionadoId(String(p.id))}
                      >
                        {obterNomePaciente(p)}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {opcaoPacienteSelecionado && (
                <div className="ex-selected-patient-banner">
                  <div className="ex-selected-patient-avatar">
                    {opcaoPacienteSelecionado.initials}
                  </div>
                  <div className="ex-selected-patient-info">
                    <strong>{opcaoPacienteSelecionado.label}</strong>
                    <small>
                      {opcaoPacienteSelecionado.badge || "Cadastro ativo"} ·{" "}
                      {contadoresPlano.ativas} exercício(s) ativo(s)
                    </small>
                  </div>
                </div>
              )}
            </div>

            <hr className="ex-divider" />

            <form
              className="ex-step-block"
              onSubmit={handleConfirmarPrescricaoLote}
            >
              <div className="ex-step-header ex-step-header-between">
                <div className="ex-step-header-left">
                  <span className="ex-step-badge">2</span>
                  <div>
                    <h3 className="ex-step-title">
                      Exercícios a indicar ({itensSelecionados.length})
                    </h3>
                    <small className="ex-step-sub">
                      Marque 1 ou vários exercícios no catálogo
                    </small>
                  </div>
                </div>

                {itensSelecionados.length > 0 && (
                  <button
                    type="button"
                    className="ex-link-btn ex-link-danger"
                    onClick={() => setSelecionadosMap({})}
                  >
                    Limpar ({itensSelecionados.length})
                  </button>
                )}
              </div>

              {/* SUGESTÕES RÁPIDAS DE FREQUÊNCIA */}
              <div className="ex-freq-presets">
                <small>Frequência sugerida (aplica aos selecionados):</small>
                <div className="ex-freq-chips">
                  {FREQUENCIAS_RAPIDAS.map((freq) => (
                    <button
                      key={freq}
                      type="button"
                      className={`ex-freq-chip ${
                        frequenciaPadrao === freq ? "ex-freq-chip-active" : ""
                      }`}
                      onClick={() => aplicarFrequenciaEmTodos(freq)}
                    >
                      {freq}
                    </button>
                  ))}
                </div>
              </div>

              {itensSelecionados.length === 0 ? (
                <div className="ex-tray-empty">
                  <span>＋</span>
                  <p>
                    Clique em <strong>+ Indicar</strong> em um ou mais exercícios
                    ao lado para montar a prescrição do paciente.
                  </p>
                </div>
              ) : (
                <div className="ex-tray-list">
                  {itensSelecionados.map(({ exercicio, frequencia }) => (
                    <div className="ex-tray-item" key={exercicio.id}>
                      <div className="ex-tray-item-head">
                        <strong>{exercicio.nome}</strong>
                        <button
                          type="button"
                          className="ex-tray-remove"
                          onClick={() => alternarSelecaoExercicio(exercicio)}
                          title="Remover da seleção"
                        >
                          ✕
                        </button>
                      </div>
                      <input
                        type="text"
                        required
                        maxLength={100}
                        aria-label={`Frequência para ${exercicio.nome}`}
                        placeholder="Frequência / séries (ex.: 3x por semana)"
                        value={frequencia}
                        onChange={(e) =>
                          atualizarFrequenciaItem(exercicio.id, e.target.value)
                        }
                      />
                    </div>
                  ))}
                </div>
              )}

              <Btn
                type="submit"
                className="ex-submit-batch-btn"
                disabled={
                  salvandoPrescricao ||
                  !pacienteSelecionadoId ||
                  itensSelecionados.length === 0
                }
              >
                {salvandoPrescricao
                  ? "Prescrevendo..."
                  : !pacienteSelecionadoId
                    ? "Selecione um paciente acima"
                    : itensSelecionados.length <= 1
                      ? "Prescrever exercício selecionado"
                      : `Prescrever ${itensSelecionados.length} exercícios ao paciente`}
              </Btn>
            </form>
          </section>
        </aside>
      </div>

      {/* SEÇÃO INFERIOR: PLANO PRESCRITO E ADESÃO DO PACIENTE SELECIONADO */}
      <section className="card ex-patient-plan-card">
        <div className="ex-plan-header">
          <div>
            <h3 className="card-title">
              {opcaoPacienteSelecionado
                ? `Plano prescrito para ${opcaoPacienteSelecionado.label}`
                : "Plano de exercícios do paciente"}
            </h3>
            <p className="card-description">
              {opcaoPacienteSelecionado
                ? "Acompanhe execuções autodeclaradas, ajuste a frequência ou pause exercícios."
                : "Selecione um paciente no painel ao lado para visualizar e gerenciar os exercícios indicados."}
            </p>
          </div>

          {pacienteSelecionadoId && (
            <div className="ex-plan-filters">
              <div className="ex-status-tabs" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={filtroStatusPlano === "ATIVAS"}
                  className={filtroStatusPlano === "ATIVAS" ? "active" : ""}
                  onClick={() => setFiltroStatusPlano("ATIVAS")}
                >
                  Ativas ({contadoresPlano.ativas})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={filtroStatusPlano === "INATIVAS"}
                  className={filtroStatusPlano === "INATIVAS" ? "active" : ""}
                  onClick={() => setFiltroStatusPlano("INATIVAS")}
                >
                  Pausadas ({contadoresPlano.inativas})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={filtroStatusPlano === "TODAS"}
                  className={filtroStatusPlano === "TODAS" ? "active" : ""}
                  onClick={() => setFiltroStatusPlano("TODAS")}
                >
                  Todas ({contadoresPlano.todas})
                </button>
              </div>

              {prescricoesPaciente.length > 3 && (
                <input
                  type="search"
                  className="ex-plan-search-input"
                  placeholder="Filtrar no plano..."
                  value={buscaPlano}
                  onChange={(e) => setBuscaPlano(e.target.value)}
                />
              )}
            </div>
          )}
        </div>

        {!pacienteSelecionadoId ? (
          <div className="ex-empty-box">
            <strong>Nenhum paciente selecionado</strong>
            <p>
              Escolha um paciente no passo 1 para consultar as prescrições ativas
              e o histórico de realização.
            </p>
          </div>
        ) : carregandoPrescricoes ? (
          <div className="ex-empty-box" role="status">
            <strong>Carregando prescrições do paciente...</strong>
          </div>
        ) : prescricoesFiltradas.length === 0 ? (
          <div className="ex-empty-box">
            <strong>Nenhuma prescrição nesta visualização</strong>
            <p>
              {prescricoesPaciente.length === 0
                ? "Este paciente ainda não possui exercícios prescritos. Selecione itens no catálogo acima para indicar."
                : "Altere o filtro entre Ativas, Pausadas ou Todas."}
            </p>
          </div>
        ) : (
          <div className="ex-plan-grid">
            {prescricoesFiltradas.map((prescricao) => {
              const regs = realizacoesPorPrescricao[prescricao.id] || [];
              const feitoHoje = realizadoHoje(regs);
              const ehResponsavel =
                !medicoAtualId ||
                String(prescricao.profissional_id || "").toLowerCase() ===
                  medicoAtualId;
              const emEdicao = editandoFreqId === prescricao.id;
              const processando = atualizandoPrescId === prescricao.id;

              return (
                <article
                  key={prescricao.id}
                  className={`ex-plan-item ${
                    !prescricao.ativa ? "ex-plan-item-inactive" : ""
                  }`}
                >
                  <div className="ex-plan-item-top">
                    <div>
                      <strong>{prescricao.exercicio?.nome}</strong>
                      <div className="ex-plan-pills">
                        <span
                          className={`status-pill ${
                            prescricao.ativa
                              ? "status-confirmed"
                              : "status-cancelled"
                          }`}
                        >
                          {prescricao.ativa ? "Ativa" : "Pausada"}
                        </span>

                        {feitoHoje ? (
                          <span className="ex-adherence-pill ex-adherence-done">
                            ✓ Realizado hoje ({regs.length} reg.)
                          </span>
                        ) : (
                          <span className="ex-adherence-pill">
                            {regs.length > 0
                              ? `${regs.length} realização(ões)`
                              : "Sem registros ainda"}
                          </span>
                        )}
                      </div>
                    </div>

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

                  <p className="ex-plan-desc">
                    {prescricao.exercicio?.descricao}
                  </p>

                  {emEdicao ? (
                    <div className="ex-freq-edit-row">
                      <input
                        type="text"
                        maxLength={100}
                        value={novaFreqValor}
                        onChange={(e) => setNovaFreqValor(e.target.value)}
                        placeholder="Nova frequência..."
                      />
                      <Btn
                        size="sm"
                        disabled={processando}
                        onClick={() => handleSalvarEdicaoFrequencia(prescricao)}
                      >
                        Salvar
                      </Btn>
                      <Btn
                        variant="secondary"
                        size="sm"
                        disabled={processando}
                        onClick={() => {
                          setEditandoFreqId(null);
                          setNovaFreqValor("");
                        }}
                      >
                        Cancelar
                      </Btn>
                    </div>
                  ) : (
                    <div className="ex-plan-bottom">
                      <span className="ex-plan-freq">
                        <strong>Frequência:</strong> {prescricao.frequencia}
                      </span>

                      {ehResponsavel ? (
                        <div className="ex-plan-actions">
                          <button
                            type="button"
                            className="ex-link-btn"
                            disabled={processando}
                            onClick={() => {
                              setEditandoFreqId(prescricao.id);
                              setNovaFreqValor(prescricao.frequencia || "");
                            }}
                          >
                            Editar frequência
                          </button>

                          <Btn
                            variant="outline"
                            size="sm"
                            disabled={processando}
                            onClick={() =>
                              handleAlternarStatusPrescricao(prescricao)
                            }
                          >
                            {prescricao.ativa ? "Pausar" : "Reativar"}
                          </Btn>
                        </div>
                      ) : (
                        <small className="ex-other-prof-note">
                          Prescrito por outro profissional
                        </small>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
