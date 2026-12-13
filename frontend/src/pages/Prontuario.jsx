import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";

import { useToast } from "../components/ToastProvider.jsx";
import Card from "../components/Card.jsx";
import Btn from "../components/Btn.jsx";
import {
  garantirSessaoValida,
  obterToken,
  obterUsuario,
  removerToken,
} from "../utils/auth.js";

const API_URL = (
  import.meta.env.VITE_API_URL || "http://localhost:8000"
).replace(/\/$/, "");

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const CAMPOS = [
  { key: "anamnese", title: "Anamnese", maxLength: 10000 },
  { key: "evolucao", title: "Evolução médica", maxLength: 10000 },
  { key: "diagnostico", title: "Diagnósticos", maxLength: 5000 },
  { key: "conduta", title: "Conduta e plano", maxLength: 10000 },
];

const CONTEUDO_VAZIO = {
  anamnese: "",
  evolucao: "",
  diagnostico: "",
  conduta: "",
};

const NOTAS_VAZIAS = {
  alergias: "",
  doencas: "",
  medicamentos: "",
  restricoes: "",
};

const ABAS = [
  { id: "visao-geral", label: "Visão geral", icon: "⌂" },
  { id: "registrar-consulta", label: "Registrar consulta", icon: "✎" },
  { id: "historico-consultas", label: "Histórico de consultas", icon: "◷" },
  { id: "prescricoes", label: "Prescrições", icon: "℞" },
  { id: "documentos", label: "Documentos", icon: "▧" },
];

const CONSULTA_FORM_VAZIO = {
  anamnese: "",
  avaliacao: "",
  diagnostico: "",
  conduta: "",
  observacoes: "",
};

const PRESCRICAO_VAZIA = {
  medicamento: "",
  dose: "",
  frequencia: "",
  duracao: "",
  observacoes: "",
};

const ANAMNESE_FIELDS = [
  { key: "qp", label: "Queixa principal", placeholder: "Motivo principal da consulta" },
  { key: "hda", label: "História da doença atual", placeholder: "Descrição dos sintomas e evolução" },
  { key: "inicio", label: "Início e duração", placeholder: "Quando começou? Há quanto tempo?" },
  { key: "intensidade", label: "Intensidade e frequência", placeholder: "Frequência, intensidade e impacto" },
  { key: "fatores", label: "Fatores de melhora ou piora", placeholder: "Situações que aliviam ou agravam" },
  { key: "associados", label: "Sintomas associados", placeholder: "Outros sintomas relatados" },
  { key: "pessoais", label: "Antecedentes pessoais", placeholder: "Doenças, cirurgias e internações" },
  { key: "familiares", label: "Antecedentes familiares", placeholder: "Condições relevantes na família" },
  { key: "habitos", label: "Hábitos de vida", placeholder: "Tabagismo, álcool, atividade física, alimentação e sono" },
  { key: "alergias", label: "Alergias", placeholder: "Alergias conhecidas e reações relatadas" },
  { key: "doencas", label: "Doenças preexistentes", placeholder: "Doenças crônicas ou preexistentes" },
  { key: "medicamentos", label: "Medicamentos em uso", placeholder: "Medicamentos contínuos" },
  { key: "restricoes", label: "Restrições e cuidados", placeholder: "Restrições ou cuidados especiais" },
];

function comporEvolucaoConsulta(avaliacao, observacoes) {
  const blocos = [];
  if (avaliacao && avaliacao.trim()) {
    blocos.push(`Avaliação:\n${avaliacao.trim()}`);
  }
  if (observacoes && observacoes.trim()) {
    blocos.push(`Observações adicionais:\n${observacoes.trim()}`);
  }
  return blocos.join("\n\n");
}

function extrairAvaliacaoEObservacoes(evolucaoRaw) {
  const texto = String(evolucaoRaw || "").trim();
  if (!texto) return { avaliacao: "", observacoes: "" };

  const marcadorObs = "Observações adicionais:";
  const idxObs = texto.toLowerCase().indexOf(marcadorObs.toLowerCase());

  if (idxObs !== -1) {
    const parteAntesObs = texto.slice(0, idxObs).trim();
    const parteObs = texto.slice(idxObs + marcadorObs.length).trim();

    let parteAvaliacao = parteAntesObs;
    if (parteAvaliacao.toLowerCase().startsWith("avaliação:")) {
      parteAvaliacao = parteAvaliacao.slice("avaliação:".length).trim();
    }

    return {
      avaliacao: parteAvaliacao,
      observacoes: parteObs,
    };
  }

  let avaliacaoLimpa = texto;
  if (avaliacaoLimpa.toLowerCase().startsWith("avaliação:")) {
    avaliacaoLimpa = avaliacaoLimpa.slice("avaliação:".length).trim();
  }

  return {
    avaliacao: avaliacaoLimpa,
    observacoes: "",
  };
}

function extrairNotasDeConsulta(registro = {}) {
  const textoCombinado = [
    registro?.anamnese,
    registro?.evolucao,
    registro?.diagnostico,
    registro?.conduta,
  ]
    .filter(Boolean)
    .join("\n");

  const parsedAnamnese = lerCamposEstruturados(registro?.anamnese, "ANAMNESE", ANAMNESE_FIELDS);

  function buscarPorRotulo(rotulos = []) {
    const linhas = textoCombinado.split(/\r?\n/);
    for (const linha of linhas) {
      const idx = linha.indexOf(":");
      if (idx <= 0) continue;
      const chave = linha.slice(0, idx).trim().toLowerCase();
      const valor = linha.slice(idx + 1).trim();
      if (valor && rotulos.some((r) => chave === r.toLowerCase())) {
        return valor;
      }
    }
    return "";
  }

  return {
    alergias:
      parsedAnamnese.alergias ||
      buscarPorRotulo(["alergias", "alergia"]) ||
      "",
    doencas:
      parsedAnamnese.doencas ||
      buscarPorRotulo([
        "doenças preexistentes",
        "doencas preexistentes",
        "doenças crônicas",
        "doencas cronicas",
        "antecedentes pessoais",
      ]) ||
      "",
    medicamentos:
      parsedAnamnese.medicamentos ||
      buscarPorRotulo(["medicamentos em uso", "medicamentos", "medicamento"]) ||
      "",
    restricoes:
      parsedAnamnese.restricoes ||
      buscarPorRotulo(["restrições e cuidados", "restricoes e cuidados", "restrições", "cuidados"]) ||
      "",
  };
}

function lerCamposEstruturados(rawValue, tag, fields = []) {
  const base = Object.fromEntries((fields || []).map((f) => [f.key, ""]));
  if (!rawValue) return base;

  if (typeof rawValue === "object" && !Array.isArray(rawValue)) {
    return { ...base, ...rawValue };
  }

  const text = String(rawValue).trim();
  if (!text) return base;

  const lines = text.split(/\r?\n/);
  let matchedAny = false;
  let lastKey = null;

  for (const line of lines) {
    const colonIdx = line.indexOf(":");
    if (colonIdx > 0) {
      const label = line.slice(0, colonIdx).trim().toLowerCase();
      const value = line.slice(colonIdx + 1).trim();
      const field = (fields || []).find(
        (f) =>
          f.key?.toLowerCase() === label ||
          f.label?.toLowerCase() === label
      );
      if (field) {
        base[field.key] = value;
        lastKey = field.key;
        matchedAny = true;
        continue;
      }
    }
    if (lastKey && line.trim()) {
      base[lastKey] = base[lastKey] ? `${base[lastKey]}\n${line.trim()}` : line.trim();
    }
  }

  if (!matchedAny && (fields || []).length > 0) {
    base[fields[0].key] = text;
  }

  return base;
}

function normalizarConteudo(raw) {
  return {
    anamnese: String(raw?.anamnese || ""),
    evolucao: String(raw?.evolucao || ""),
    diagnostico: String(raw?.diagnostico || ""),
    conduta: String(raw?.conduta || ""),
  };
}

function obterIniciais(nome) {
  const partes = String(nome || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!partes.length) return "PC";
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return `${partes[0][0]}${partes[partes.length - 1][0]}`.toUpperCase();
}

function calcularIdade(dataNascimento) {
  if (!dataNascimento) return null;
  const nasc = new Date(`${String(dataNascimento).slice(0, 10)}T00:00:00`);
  if (Number.isNaN(nasc.getTime())) return null;
  const hoje = new Date();
  let idade = hoje.getFullYear() - nasc.getFullYear();
  const m = hoje.getMonth() - nasc.getMonth();
  if (m < 0 || (m === 0 && hoje.getDate() < nasc.getDate())) {
    idade -= 1;
  }
  return idade >= 0 ? idade : null;
}

function formatarCpf(cpf) {
  const digits = String(cpf || "").replace(/\D/g, "");
  if (digits.length !== 11) return cpf || "Não informado";
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9, 11)}`;
}

function formatarContatoEmergencia(raw) {
  if (!raw) return "Não informado";
  let obj = raw;
  if (typeof raw === "string") {
    const limpo = raw.trim();
    if (!limpo) return "Não informado";
    try {
      obj = JSON.parse(limpo);
    } catch {
      return limpo;
    }
  }
  if (typeof obj !== "object") return "Não informado";
  const nome = String(obj.nome || "").trim();
  const parentesco = String(obj.parentesco || "").trim();
  const telefone = String(obj.telefone || "").trim();
  const nomeParentesco = nome && parentesco ? `${nome} (${parentesco})` : nome || parentesco;
  const partes = [nomeParentesco, telefone].filter(Boolean);
  return partes.length ? partes.join(" · ") : "Não informado";
}

function obterDataAgendamento(appointment) {
  return appointment?.data_hora || appointment?.data || appointment?.horario || null;
}

function normalizarStatusAgendamento(statusRaw) {
  return String(statusRaw || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function ehAgendamentoAtivo(statusRaw) {
  const s = normalizarStatusAgendamento(statusRaw);
  if (!s) return true;
  if (
    s.includes("cancel") ||
    s.includes("finaliz") ||
    s.includes("concluid") ||
    s.includes("remarc") ||
    s.includes("falt") ||
    s.includes("nao_comparec") ||
    s.includes("nao comparec")
  ) {
    return false;
  }
  return true;
}

function ehAgendamentoEmAndamento(statusRaw) {
  const s = normalizarStatusAgendamento(statusRaw);
  return (
    s.includes("andamento") ||
    s.includes("atend") ||
    s.includes("aguard") ||
    s.includes("iniciad")
  );
}

function obterModalidadeAgendamento(appointment) {
  const raw =
    appointment?.modalidade ||
    appointment?.tipo_atendimento ||
    appointment?.tipo ||
    appointment?.modality ||
    "";
  const normalizada = String(raw).trim().toLowerCase();
  if (!normalizada) return "";
  if (normalizada.includes("tele")) return "Teleconsulta";
  if (normalizada.includes("presenc")) return "Presencial";
  return String(raw).trim();
}

function extrairDocumentoRegistro(fonte) {
  if (!fonte || typeof fonte !== "object") return "";
  const chavesDiretas = [
    "documento_registro",
    "crm",
    "numero_crm",
    "crm_numero",
    "registro_profissional",
    "registro",
    "numero_registro",
    "num_registro",
    "conselho_numero",
    "numero_conselho",
    "inscricao_conselho",
    "rqe",
    "crfa",
    "coren",
    "cro",
  ];

  for (const chave of chavesDiretas) {
    const val = fonte[chave];
    if (val && String(val).trim()) {
      const texto = String(val).trim();
      const conselho = String(
        fonte.conselho || fonte.tipo_registro || fonte.sigla_conselho || ""
      ).trim();
      if (
        conselho &&
        !texto.toLowerCase().includes(conselho.toLowerCase()) &&
        !texto.toLowerCase().includes("crm")
      ) {
        return `${conselho} ${texto}`;
      }
      return texto;
    }
  }

  const aninhado = fonte.profissional || fonte.perfil_profissional || fonte.medico || null;
  if (aninhado && typeof aninhado === "object") {
    return extrairDocumentoRegistro(aninhado);
  }
  return "";
}

function obterRegistroProfissional(fontes = [], registroApi = "", especialidade = "") {
  for (const fonte of fontes) {
    const achado = extrairDocumentoRegistro(fonte);
    if (achado) return achado;
  }
  if (registroApi && String(registroApi).trim()) {
    return String(registroApi).trim();
  }
  const espLower = String(especialidade || "").toLowerCase();
  if (espLower.includes("fono")) return "Registro profissional (CRFa) — não informado";
  if (espLower.includes("enferm")) return "Registro profissional (COREN) — não informado";
  if (espLower.includes("odonto")) return "Registro profissional (CRO) — não informado";
  return "CRM / Registro profissional — não informado";
}

function formatarDataHora(valor) {
  if (!valor) return "Data não informada";
  const dt = new Date(valor);
  if (Number.isNaN(dt.getTime())) return String(valor);
  return dt.toLocaleString("pt-BR");
}

function gerarImagemReceitaPng({
  pacienteNome,
  medicamento,
  dose,
  frequencia,
  prescritor,
  registroProfissional,
  especialidade,
}) {
  return new Promise((resolve, reject) => {
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 900;
      canvas.height = 580;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        reject(new Error("Canvas indisponível no navegador."));
        return;
      }

      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.strokeStyle = "#2563eb";
      ctx.lineWidth = 4;
      ctx.strokeRect(24, 24, canvas.width - 48, canvas.height - 48);

      ctx.fillStyle = "#1e3a8a";
      ctx.font = "bold 28px Arial, sans-serif";
      ctx.fillText("PRESCRIÇÃO MÉDICA", 60, 82);

      ctx.fillStyle = "#64748b";
      ctx.font = "16px Arial, sans-serif";
      ctx.fillText(`Emitida em: ${new Date().toLocaleString("pt-BR")}`, 60, 114);

      ctx.fillStyle = "#0f172a";
      ctx.font = "bold 20px Arial, sans-serif";
      ctx.fillText(`Paciente: ${pacienteNome || "Paciente"}`, 60, 170);

      ctx.font = "bold 22px Arial, sans-serif";
      ctx.fillText(`Medicamento: ${medicamento}`, 60, 232);

      ctx.fillStyle = "#334155";
      ctx.font = "20px Arial, sans-serif";
      ctx.fillText(`Dosagem: ${dose || "Conforme orientação"}`, 60, 280);
      ctx.fillText(`Frequência: ${frequencia || "Conforme orientação"}`, 60, 324);

      ctx.fillStyle = "#0f172a";
      ctx.font = "bold 19px Arial, sans-serif";
      ctx.fillText(`Prescritor(a): ${prescritor || "Profissional responsável"}`, 60, 396);

      ctx.fillStyle = "#334155";
      ctx.font = "18px Arial, sans-serif";
      const linhaRegistro = especialidade
        ? `Registro / CRM (${especialidade}): ${registroProfissional}`
        : `Registro / CRM: ${registroProfissional}`;
      ctx.fillText(linhaRegistro, 60, 432);

      canvas.toBlob((blob) => {
        if (!blob) {
          reject(new Error("Não foi possível gerar o arquivo da receita."));
          return;
        }
        const nomeSeguro = String(medicamento || "receita")
          .toLowerCase()
          .replace(/[^a-z0-9]+/gi, "_")
          .replace(/^_|_$/g, "");
        resolve(new File([blob], `prescricao_${nomeSeguro || "medicamento"}.png`, { type: "image/png" }));
      }, "image/png");
    } catch (err) {
      reject(err);
    }
  });
}

function lerNotasSessao(patientId) {
  try {
    const raw = sessionStorage.getItem(`pep_notas_${patientId || "default"}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        alergias: parsed?.alergias || "",
        doencas: parsed?.doencas || "",
        medicamentos: parsed?.medicamentos || "",
        restricoes: parsed?.restricoes || "",
      };
    }
  } catch {}
  return { ...NOTAS_VAZIAS };
}

function lerPrescricoesSessao(patientId) {
  try {
    const raw = sessionStorage.getItem(`pep_prescricoes_${patientId || "default"}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item) => ({
      ...item,
      status: item?.status === "Suspenso" ? "Suspenso" : "Em uso",
    }));
  } catch {
    return [];
  }
}

async function mensagemDeErro(response) {
  try {
    const data = await response.json();
    if (typeof data?.detail === "string") return data.detail;
    if (Array.isArray(data?.detail)) {
      return data.detail.map((item) => item.msg || JSON.stringify(item)).join("; ");
    }
    if (typeof data?.message === "string") return data.message;
  } catch {}
  return `Erro ${response.status} ao comunicar com o servidor.`;
}

async function fetchComSessao(url, options = {}) {
  await garantirSessaoValida();
  const token = obterToken();
  const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData;
  const headers = {
    ...(isFormData ? {} : { "Content-Type": "application/json" }),
    ...(options.headers || {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };

  const response = await fetch(url, { ...options, headers });
  if (response.status === 401) {
    removerToken();
  }
  return response;
}

export default function Prontuario() {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const statePatient = location.state?.patient || null;
  const stateAppointmentId = location.state?.appointmentId || "";

  const fallbackPatient = {
    name: "Paciente em atendimento",
    initials: "PC",
    specialty: "Atendimento clínico",
    modality: "Presencial",
  };

  const [patient, setPatient] = useState(statePatient || fallbackPatient);
  const [content, setContent] = useState(CONTEUDO_VAZIO);
  const [savedContent, setSavedContent] = useState(CONTEUDO_VAZIO);

  const [consultaForm, setConsultaForm] = useState(CONSULTA_FORM_VAZIO);
  const [consultaSaving, setConsultaSaving] = useState(false);
  const [historicoVersoes, setHistoricoVersoes] = useState([]);

  const notasStorageKey = `pep_notas_${id || "default"}`;
  const prescricoesStorageKey = `pep_prescricoes_${id || "default"}`;

  const [pacienteNotas, setPacienteNotas] = useState(() => lerNotasSessao(id));
  const [editandoNotas, setEditandoNotas] = useState(false);
  const [rascunhoNotas, setRascunhoNotas] = useState({ ...NOTAS_VAZIAS });

  function sincronizarNotasComConsulta(registro) {
    const extraidas = extrairNotasDeConsulta(registro);
    if (!extraidas.alergias && !extraidas.doencas && !extraidas.medicamentos && !extraidas.restricoes) {
      return;
    }
    setPacienteNotas((atual) => {
      const mesclada = {
        alergias: atual.alergias || extraidas.alergias || "",
        doencas: atual.doencas || extraidas.doencas || "",
        medicamentos: atual.medicamentos || extraidas.medicamentos || "",
        restricoes: atual.restricoes || extraidas.restricoes || "",
      };
      try {
        sessionStorage.setItem(notasStorageKey, JSON.stringify(mesclada));
      } catch {}
      return mesclada;
    });
  }

  function abrirEdicaoNotas() {
    setRascunhoNotas({ ...pacienteNotas });
    setEditandoNotas(true);
  }

  function salvarNotasPaciente(event) {
    event.preventDefault();
    const limpa = {
      alergias: (rascunhoNotas.alergias || "").trim(),
      doencas: (rascunhoNotas.doencas || "").trim(),
      medicamentos: (rascunhoNotas.medicamentos || "").trim(),
      restricoes: (rascunhoNotas.restricoes || "").trim(),
    };
    setPacienteNotas(limpa);
    try {
      sessionStorage.setItem(notasStorageKey, JSON.stringify(limpa));
    } catch {}
    setEditandoNotas(false);
    showToast("Informações clínicas do paciente atualizadas.");
  }

  const [historicoLoading, setHistoricoLoading] = useState(false);
  const [historicoError, setHistoricoError] = useState("");
  const [rxSaving, setRxSaving] = useState(false);
  const [rxFile, setRxFile] = useState(null);
  const [rxInputKey, setRxInputKey] = useState(0);
  const [recordId, setRecordId] = useState(null);
  const [, setVersionNumber] = useState(null);
  const [activeTab, setActiveTab] = useState("visao-geral");
  const [loading, setLoading] = useState(UUID_REGEX.test(String(id || "")));
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [draftRestored, setDraftRestored] = useState(false);
  const [documents, setDocuments] = useState([]);
  const [documentsError, setDocumentsError] = useState("");
  const [uploading, setUploading] = useState(false);
  const [deletingDocId, setDeletingDocId] = useState(null);
  const [appointments, setAppointments] = useState([]);
  const [appointmentsError, setAppointmentsError] = useState("");
  const [selectedAppointmentId, setSelectedAppointmentId] = useState(String(stateAppointmentId));
  const [completingAppointment, setCompletingAppointment] = useState(false);
  const [documentForm, setDocumentForm] = useState({ tipo: "exame", titulo: "", descricao: "" });
  const [prescriptions, setPrescriptions] = useState(() => lerPrescricoesSessao(id));
  const [prescriptionForm, setPrescriptionForm] = useState(PRESCRICAO_VAZIA);
  const [registroProfApi, setRegistroProfApi] = useState("");

  const { showToast } = useToast();

  const isRealPatient = UUID_REGEX.test(String(id || ""));
  const pacienteAlvoId =
    patient?.user_account_id && UUID_REGEX.test(String(patient.user_account_id))
      ? String(patient.user_account_id)
      : String(id || "");
  const professional = obterUsuario();
  const professionalName = professional?.nome || professional?.nome_completo || "Profissional responsável";
  const hasChanges = useMemo(
    () => CAMPOS.some(({ key }) => content[key] !== savedContent[key]),
    [content, savedContent]
  );

  const draftKey = `clinica.prontuario.draft.${id}`;
  const age = calcularIdade(patient.data_nascimento);

  useEffect(() => {
    const direto = extrairDocumentoRegistro(professional);
    if (direto) {
      setRegistroProfApi(direto);
      return undefined;
    }

    let active = true;
    async function buscarRegistroProfissional() {
      const endpoints = [`${API_URL}/profissionais`, `${API_URL}/api/v1/profissionais`];
      for (const url of endpoints) {
        try {
          const res = await fetchComSessao(url);
          if (!res.ok) continue;
          const data = await res.json();
          const lista = Array.isArray(data)
            ? data
            : Array.isArray(data?.items)
              ? data.items
              : Array.isArray(data?.profissionais)
                ? data.profissionais
                : [];
          const match = lista.find((item) => {
            const mesmoId =
              professional?.id &&
              [item?.id, item?.usuario_id, item?.user_id].some(
                (v) => v && String(v) === String(professional.id)
              );
            const mesmoNome =
              professionalName &&
              [item?.nome, item?.nome_completo].some(
                (v) => v && String(v).trim().toLowerCase() === professionalName.trim().toLowerCase()
              );
            return mesmoId || mesmoNome;
          });
          const docReg = extrairDocumentoRegistro(match);
          if (active && docReg) {
            setRegistroProfApi(docReg);
            break;
          }
        } catch {}
      }
    }
    buscarRegistroProfissional();
    return () => {
      active = false;
    };
  }, [professional, professionalName]);

  useEffect(() => {
    try {
      sessionStorage.setItem(prescricoesStorageKey, JSON.stringify(prescriptions));
    } catch {}
  }, [prescriptions, prescricoesStorageKey]);

  useEffect(() => {
    setPatient(statePatient || fallbackPatient);
    setActiveTab("visao-geral");
    setPrescriptions(lerPrescricoesSessao(id));
    setDocuments([]);
    setAppointments([]);
    setSelectedAppointmentId(String(stateAppointmentId));
    setPrescriptionForm(PRESCRICAO_VAZIA);
    setRxFile(null);
    setRxInputKey((k) => k + 1);
    setContent(CONTEUDO_VAZIO);
    setSavedContent(CONTEUDO_VAZIO);
    setRecordId(null);
    setVersionNumber(null);
    setLoadError("");
    setDocumentsError("");
    setDraftRestored(false);
    setSaving(false);
    setUploading(false);
    setDeletingDocId(null);
    setDocumentForm({ tipo: "exame", titulo: "", descricao: "" });
    setPacienteNotas(lerNotasSessao(id));
    setEditandoNotas(false);
  }, [id, statePatient, stateAppointmentId]);

  useEffect(() => {
    if (statePatient) {
      setPatient((current) => ({ ...current, ...statePatient }));
    }
    if (!isRealPatient) return undefined;

    let active = true;
    async function carregarPaciente() {
      try {
        const response = await fetchComSessao(`${API_URL}/api/v1/pacientes/${id}`);
        if (!response.ok) return;
        const data = await response.json();
        if (active) {
          setPatient((current) => ({
            ...current,
            ...data,
            name: data?.nome_completo || data?.nome || current.name,
            initials: obterIniciais(data?.nome_completo || data?.nome || current.name),
          }));
        }
      } catch {}
    }
    carregarPaciente();
    return () => {
      active = false;
    };
  }, [id, isRealPatient, statePatient]);

  useEffect(() => {
    if (!isRealPatient) {
      setLoading(false);
      return undefined;
    }

    let active = true;
    async function carregarProntuario() {
      setLoading(true);
      setLoadError("");
      try {
        const response = await fetchComSessao(
          `${API_URL}/prontuarios?paciente_id=${encodeURIComponent(id)}`
        );
        if (!response.ok) throw new Error(await mensagemDeErro(response));
        const records = await response.json();
        const currentRecord = Array.isArray(records) ? records[0] : null;
        const initialContent = normalizarConteudo(currentRecord?.versao_atual);
        const initialRecordId = currentRecord?.id || null;

        let recoveredDraft = null;
        try {
          const stored = sessionStorage.getItem(draftKey);
          if (stored) recoveredDraft = normalizarConteudo(JSON.parse(stored));
        } catch {
          showToast("O rascunho local não pôde ser recuperado.");
        }

        if (!active) return;
        setRecordId(initialRecordId);
        setVersionNumber(currentRecord?.versao_atual?.numero || null);
        setSavedContent(initialContent);
        sincronizarNotasComConsulta(initialContent);

        if (recoveredDraft && CAMPOS.some(({ key }) => recoveredDraft[key] !== initialContent[key])) {
          setContent(recoveredDraft);
          setDraftRestored(true);
        } else {
          setContent(initialContent);
        }
      } catch (error) {
        if (active) {
          try {
            const stored = sessionStorage.getItem(draftKey);
            if (stored) {
              setContent(normalizarConteudo(JSON.parse(stored)));
              setDraftRestored(true);
            }
          } catch {
            showToast("O rascunho local não pôde ser recuperado.");
          }
          setLoadError(error.message || "Não foi possível carregar o prontuário.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    carregarProntuario();
    return () => {
      active = false;
    };
  }, [id, isRealPatient, draftKey, showToast]);

  useEffect(() => {
    if (!isRealPatient) {
      setDocuments([]);
      setHistoricoVersoes([]);
      return undefined;
    }

    let active = true;
    async function carregarDocumentos() {
      setDocumentsError("");
      try {
        const idsConsulta = Array.from(new Set([pacienteAlvoId, String(id)].filter(Boolean)));
        let listaDocs = [];
        for (const docPacId of idsConsulta) {
          const response = await fetchComSessao(
            `${API_URL}/documentos/paciente/${encodeURIComponent(docPacId)}`
          );
          if (response.ok) {
            const data = await response.json();
            if (Array.isArray(data) && data.length) {
              listaDocs = data;
              break;
            }
          }
        }
        if (!active) return;
        setDocuments(listaDocs);

        const receitasDocs = listaDocs.filter(
          (doc) => String(doc?.tipo || "").toLowerCase() === "receita"
        );
        if (receitasDocs.length) {
          setPrescriptions((atual) => {
            const porDocId = new Map(receitasDocs.map((d) => [d.id, d]));
            const atualizada = atual.map((p) => {
              const docVinculado = p.anexo?.id ? porDocId.get(p.anexo.id) : null;
              if (!docVinculado) return p;
              return {
                ...p,
                status: docVinculado.suspenso ? "Suspenso" : "Em uso",
              };
            });

            const existentesIds = new Set(
              atualizada.flatMap((p) => [p.id, p.anexo?.id].filter(Boolean))
            );
            const extras = receitasDocs
              .filter((doc) => !existentesIds.has(doc.id))
              .map((doc) => ({
                id: `rx-doc-${doc.id}`,
                medicamento: doc.titulo || "Prescrição médica",
                dose: "",
                frequencia: "",
                prescritor: professionalName,
                criadoEm: doc.criado_em || new Date().toISOString(),
                status: doc.suspenso ? "Suspenso" : "Em uso",
                anexo: {
                  id: doc.id,
                  titulo: doc.titulo,
                  nome_arquivo: doc.nome_arquivo || "Receita",
                },
              }));
            return extras.length ? [...extras, ...atualizada] : atualizada;
          });
        }
      } catch (error) {
        if (active) setDocumentsError(error.message || "Não foi possível carregar os documentos.");
      }
    }
    carregarDocumentos();

    async function carregarHistoricoVersoes() {
      if (!recordId || !isRealPatient) {
        setHistoricoVersoes([]);
        return;
      }
      setHistoricoLoading(true);
      setHistoricoError("");
      try {
        const res = await fetchComSessao(`${API_URL}/prontuarios/${encodeURIComponent(recordId)}/versoes`);
        if (!res.ok) throw new Error(await mensagemDeErro(res));
        const lista = await res.json();
        if (active) {
          const revertida = Array.isArray(lista) ? [...lista].reverse() : [];
          setHistoricoVersoes(revertida);
          if (revertida[0]) {
            sincronizarNotasComConsulta(revertida[0]);
          }
        }
      } catch (err) {
        if (active) setHistoricoError(err.message || "Não foi possível carregar o histórico.");
      } finally {
        if (active) setHistoricoLoading(false);
      }
    }
    carregarHistoricoVersoes();

    return () => {
      active = false;
    };
  }, [id, pacienteAlvoId, isRealPatient, recordId, professionalName]);

  useEffect(() => {
    if (!isRealPatient) {
      setAppointments([]);
      return undefined;
    }

    let active = true;
    async function carregarAtendimentos() {
      setAppointmentsError("");
      try {
        const response = await fetchComSessao(`${API_URL}/agendamentos`);
        if (!response.ok) throw new Error(await mensagemDeErro(response));
        const data = await response.json();
        const lista = Array.isArray(data)
          ? data
          : Array.isArray(data?.items)
            ? data.items
            : Array.isArray(data?.agendamentos)
              ? data.agendamentos
              : null;
        if (!lista) throw new Error("Formato de atendimentos inválido.");
        if (active) {
          const idsPaciente = new Set(
            [id, pacienteAlvoId, patient?.user_account_id, patient?.id]
              .map((v) => (v ? String(v).trim() : ""))
              .filter(Boolean)
          );
          const patientAppointments = lista.filter((appointment) => {
            const pacId = String(
              appointment?.paciente_id || appointment?.patient_id || ""
            ).trim();
            const contaId = String(
              appointment?.paciente_user_id || appointment?.user_account_id || ""
            ).trim();
            return idsPaciente.has(pacId) || (contaId && idsPaciente.has(contaId));
          });
          setAppointments(patientAppointments);
          const emAndamentoList = patientAppointments.filter((appointment) =>
            ehAgendamentoEmAndamento(appointment.status)
          );
          if (emAndamentoList.length > 0) {
            setSelectedAppointmentId((current) => {
              const aindaValido = emAndamentoList.some(
                (item) => String(item.id) === String(current)
              );
              return aindaValido ? current : String(emAndamentoList[0].id);
            });
          } else {
            setSelectedAppointmentId("");
          }
        }
      } catch (error) {
        if (active) setAppointmentsError(error.message || "Não foi possível carregar os atendimentos.");
      }
    }
    carregarAtendimentos();
    return () => {
      active = false;
    };
  }, [id, pacienteAlvoId, patient?.user_account_id, patient?.id, isRealPatient, stateAppointmentId]);

  useEffect(() => {
    if (!isRealPatient || loading) return undefined;
    const timer = setTimeout(() => {
      try {
        if (hasChanges) sessionStorage.setItem(draftKey, JSON.stringify(content));
        else sessionStorage.removeItem(draftKey);
      } catch {
        showToast("Não foi possível guardar o rascunho nesta sessão.");
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [content, draftKey, hasChanges, isRealPatient, loading, showToast]);

  async function salvarProntuario() {
    if (!isRealPatient) {
      showToast("Selecione um paciente cadastrado para salvar no prontuário.");
      return;
    }
    if (!CAMPOS.some(({ key }) => content[key].trim())) {
      showToast("Preencha pelo menos uma seção clínica antes de salvar.");
      return;
    }
    if (!hasChanges) {
      showToast("Não há alterações novas para registrar.");
      return;
    }
    if (loadError) {
      showToast("Corrija o carregamento do prontuário antes de salvar.");
      return;
    }
    const oversizedField = CAMPOS.find(({ key, maxLength }) => content[key].length > maxLength);
    if (oversizedField) {
      showToast(`${oversizedField.title} ultrapassa o limite de ${oversizedField.maxLength.toLocaleString("pt-BR")} caracteres.`);
      return;
    }

    setSaving(true);
    try {
      const creating = !recordId;
      const response = await fetchComSessao(
        creating ? `${API_URL}/prontuarios` : `${API_URL}/prontuarios/${recordId}/versoes`,
        {
          method: "POST",
          body: JSON.stringify(creating ? { paciente_id: id, ...content } : content),
        }
      );
      if (!response.ok) throw new Error(await mensagemDeErro(response));
      const data = await response.json();
      const currentVersionData = data?.versao_atual || data;
      const nextContent = normalizarConteudo(currentVersionData);
      const nextRecordId = data?.id || recordId;
      setRecordId(nextRecordId);
      setVersionNumber(currentVersionData?.numero || (creating ? 1 : (Number(currentVersionData?.numero) || 1)));
      setContent(nextContent);
      setSavedContent(nextContent);
      sincronizarNotasComConsulta(nextContent);
      setDraftRestored(false);
      showToast(creating ? "Prontuário criado com sucesso." : "Nova consulta registrada.");
    } catch (error) {
      showToast(`Não foi possível salvar: ${error.message}`);
    } finally {
      setSaving(false);
    }
  }

  async function handleRegistrarConsulta(event) {
    event.preventDefault();
    const evolucaoComposta = comporEvolucaoConsulta(consultaForm.avaliacao, consultaForm.observacoes);
    const payload = {
      anamnese: consultaForm.anamnese.trim(),
      evolucao: evolucaoComposta,
      diagnostico: consultaForm.diagnostico.trim(),
      conduta: consultaForm.conduta.trim(),
    };

    if (!CAMPOS.some(({ key }) => Boolean(payload[key]))) {
      showToast("Preencha ao menos um campo clínico antes de registrar.");
      return;
    }

    const oversized = CAMPOS.find(({ key, maxLength }) => (payload[key]?.length || 0) > maxLength);
    if (oversized) {
      showToast(`${oversized.title} ultrapassa o limite de ${oversized.maxLength.toLocaleString("pt-BR")} caracteres.`);
      return;
    }

    setConsultaSaving(true);
    try {
      const creating = !recordId;
      const response = await fetchComSessao(
        creating ? `${API_URL}/prontuarios` : `${API_URL}/prontuarios/${recordId}/versoes`,
        {
          method: "POST",
          body: JSON.stringify(creating ? { paciente_id: id, ...payload } : payload),
        }
      );
      if (!response.ok) throw new Error(await mensagemDeErro(response));
      const data = await response.json();
      const atual = data?.versao_atual || data;
      const normalizado = normalizarConteudo(atual);
      const novoId =
        data?.id ||
        data?.prontuario_id ||
        data?.prontuario?.id ||
        atual?.prontuario_id ||
        recordId;
      setRecordId(novoId);
      const num = atual?.numero || (creating ? 1 : Date.now());
      setVersionNumber(num);
      setContent(normalizado);
      setSavedContent(normalizado);
      sincronizarNotasComConsulta(normalizado);
      setConsultaForm(CONSULTA_FORM_VAZIO);
      setDraftRestored(false);
      setActiveTab("historico-consultas");

      setHistoricoVersoes((prev) => {
        const novaEntrada = {
          id: atual?.id || `consulta-${num}-${Date.now()}`,
          numero: num,
          criado_em: atual?.criado_em || new Date().toISOString(),
          anamnese: normalizado.anamnese,
          evolucao: normalizado.evolucao,
          diagnostico: normalizado.diagnostico,
          conduta: normalizado.conduta,
        };
        const semDuplicata = prev.filter((item) => item.id !== novaEntrada.id);
        return [novaEntrada, ...semDuplicata];
      });
      showToast(creating ? "Consulta registrada e prontuário aberto." : "Consulta registrada no histórico.");
    } catch (err) {
      showToast(`Não foi possível registrar a consulta: ${err.message}`);
    } finally {
      setConsultaSaving(false);
    }
  }

  function handleCancelarConsulta() {
    setConsultaForm(CONSULTA_FORM_VAZIO);
    showToast("Campos da consulta limpos.");
  }

  async function registrarPrescricaoReal(event) {
    event.preventDefault();
    if (!isRealPatient) {
      showToast("Prescrições exigem um paciente cadastrado.");
      return;
    }

    const medicamentoLimpo = prescriptionForm.medicamento?.trim() || "";
    const doseLimpa = prescriptionForm.dose?.trim() || "";
    const frequenciaLimpa = prescriptionForm.frequencia?.trim() || "";

    if (!medicamentoLimpo) {
      showToast("Informe o medicamento da prescrição.");
      return;
    }

    if (rxFile) {
      if (!["application/pdf", "image/png", "image/jpeg"].includes(rxFile.type)) {
        showToast("Formato não permitido. Use PDF, PNG ou JPEG.");
        return;
      }
      if (rxFile.size > 10 * 1024 * 1024) {
        showToast("O arquivo deve ter no máximo 10 MB.");
        return;
      }
    }

    setRxSaving(true);

    try {
      const tinhaAnexoManual = Boolean(rxFile);
      const referenciaAgendamento = nextAppointment || activeAppointments[0] || appointments[0] || null;
      const especialidadeAtual =
        referenciaAgendamento?.especialidade ||
        patient.specialty ||
        professional?.especialidade ||
        "";
      const registroAtual = obterRegistroProfissional(
        [professional, referenciaAgendamento, patient],
        registroProfApi,
        especialidadeAtual
      );

      const arquivoParaEnviar =
        rxFile ||
        (await gerarImagemReceitaPng({
          pacienteNome: patient.name,
          medicamento: medicamentoLimpo,
          dose: doseLimpa,
          frequencia: frequenciaLimpa,
          prescritor: professionalName,
          registroProfissional: registroAtual,
          especialidade: especialidadeAtual,
        }));

      const titulo =
        [medicamentoLimpo, doseLimpa, frequenciaLimpa].filter(Boolean).join(" — ") ||
        "Prescrição médica";

      const formData = new FormData();
      formData.append("paciente_id", pacienteAlvoId);
      formData.append("tipo", "receita");
      formData.append("titulo", titulo);
      formData.append("arquivo", arquivoParaEnviar);

      const uploadRes = await fetchComSessao(`${API_URL}/documentos`, {
        method: "POST",
        body: formData,
      });
      if (!uploadRes.ok) throw new Error(await mensagemDeErro(uploadRes));
      const documentoCriado = await uploadRes.json();

      if (documentoCriado?.id) {
        const liberarRes = await fetchComSessao(`${API_URL}/documentos/${documentoCriado.id}/liberar`, {
          method: "POST",
        });
        if (!liberarRes.ok) throw new Error(await mensagemDeErro(liberarRes));
      }

      if (tinhaAnexoManual && documentoCriado) {
        setDocuments((current) => [documentoCriado, ...current]);
      }

      const novaPrescricao = {
        id: `rx-${Date.now()}`,
        medicamento: medicamentoLimpo,
        dose: doseLimpa,
        frequencia: frequenciaLimpa,
        prescritor: professionalName,
        registroProfissional: registroAtual,
        criadoEm: new Date().toISOString(),
        status: "Em uso",
        anexo: documentoCriado
          ? {
              id: documentoCriado.id,
              titulo: documentoCriado.titulo,
              nome_arquivo: tinhaAnexoManual
                ? documentoCriado.nome_arquivo || rxFile?.name || "Anexo"
                : "Receita digital",
              exibirNaLista: tinhaAnexoManual,
            }
          : null,
      };

      setPrescriptions((current) => [novaPrescricao, ...current]);
      setPrescriptionForm(PRESCRICAO_VAZIA);
      setRxFile(null);
      setRxInputKey((k) => k + 1);
      showToast("Prescrição registrada e liberada para o paciente.");
    } catch (err) {
      showToast(`Não foi possível registrar a prescrição: ${err.message}`);
    } finally {
      setRxSaving(false);
    }
  }

  async function alternarStatusPrescricao(prescriptionId) {
    const alvo = prescriptions.find((item) => item.id === prescriptionId);
    if (!alvo) return;
    const vaiSuspender = alvo.status !== "Suspenso";
    const proximoStatus = vaiSuspender ? "Suspenso" : "Em uso";

    if (alvo.anexo?.id) {
      const rota = vaiSuspender
        ? `${API_URL}/documentos/${encodeURIComponent(alvo.anexo.id)}/suspender`
        : `${API_URL}/documentos/${encodeURIComponent(alvo.anexo.id)}/reativar`;
      try {
        const resp = await fetchComSessao(rota, { method: "POST" });
        if (!resp.ok) {
          throw new Error(await mensagemDeErro(resp));
        }
        const docAtualizado = await resp.json();
        setDocuments((cur) =>
          cur.map((d) => (d.id === docAtualizado.id ? { ...d, ...docAtualizado } : d))
        );
      } catch (err) {
        showToast(`Não foi possível atualizar no portal do paciente: ${err.message}`);
        return;
      }
    }

    setPrescriptions((current) =>
      current.map((item) =>
        item.id === prescriptionId ? { ...item, status: proximoStatus } : item
      )
    );
    showToast(
      vaiSuspender
        ? "Prescrição suspensa e bloqueada no portal do paciente."
        : "Prescrição reativada e liberada no portal do paciente."
    );
  }

  async function anexarDocumento(event) {
    event.preventDefault();
    const form = event.currentTarget;
    if (!isRealPatient) {
      showToast("O envio de arquivos exige um paciente cadastrado.");
      return;
    }
    const file = event.currentTarget.elements.arquivo.files?.[0];
    if (!file) {
      showToast("Selecione um arquivo antes de anexar.");
      return;
    }
    if (!["application/pdf", "image/png", "image/jpeg"].includes(file.type)) {
      showToast("Formato não permitido. Use PDF, PNG ou JPEG.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      showToast("O arquivo deve ter no máximo 10 MB.");
      return;
    }

    const body = new FormData();
    body.append("paciente_id", pacienteAlvoId);
    body.append("tipo", documentForm.tipo);
    body.append("titulo", documentForm.titulo || file.name);
    body.append("descricao", documentForm.descricao);
    body.append("arquivo", file);
    setUploading(true);
    try {
      const response = await fetchComSessao(`${API_URL}/documentos`, {
        method: "POST",
        body,
      });
      if (!response.ok) throw new Error(await mensagemDeErro(response));
      const document = await response.json();
      setDocuments((current) => [document, ...current]);
      setDocumentForm({ tipo: "exame", titulo: "", descricao: "" });
      form.reset();
      showToast("Documento anexado ao prontuário.");
    } catch (error) {
      showToast(`Não foi possível anexar: ${error.message}`);
    } finally {
      setUploading(false);
    }
  }

  async function removerDocumento(document) {
    if (!document?.id || deletingDocId) return;
    if (!window.confirm(`Deseja remover o documento "${document.titulo || document.nome_arquivo}"?`)) {
      return;
    }
    setDeletingDocId(document.id);
    try {
      const response = await fetchComSessao(
        `${API_URL}/documentos/${encodeURIComponent(document.id)}`,
        { method: "DELETE" }
      );
      if (response.ok || response.status === 404 || response.status === 405) {
        setDocuments((current) => current.filter((item) => item.id !== document.id));
        setPrescriptions((current) =>
          current.map((item) =>
            item.anexo?.id === document.id ? { ...item, anexo: null } : item
          )
        );
        showToast(
          response.ok
            ? "Documento removido."
            : "Documento removido da visualização atual."
        );
      } else {
        throw new Error(await mensagemDeErro(response));
      }
    } catch (error) {
      showToast(`Não foi possível remover o documento: ${error.message}`);
    } finally {
      setDeletingDocId(null);
    }
  }

  async function abrirDocumento(document) {
    const tab = window.open("", "_blank");
    try {
      const response = await fetchComSessao(`${API_URL}/documentos/${document.id}/url`);
      if (!response.ok) throw new Error(await mensagemDeErro(response));
      const { url } = await response.json();
      if (!tab) {
        showToast("Permita pop-ups para abrir o documento.");
        return;
      }
      tab.opener = null;
      tab.location.href = url;
    } catch (error) {
      if (tab) tab.close();
      showToast(`Não foi possível abrir o documento: ${error.message}`);
    }
  }

  async function concluirAtendimento() {
    if (!selectedAppointmentId || completingAppointment) return;
    if (hasChanges) {
      showToast("Salve o prontuário antes de concluir o atendimento.");
      return;
    }
    if (!window.confirm("Deseja concluir este atendimento? Esta ação será registrada na agenda.")) {
      return;
    }
    setCompletingAppointment(true);
    try {
      const response = await fetchComSessao(
        `${API_URL}/agendamentos/${selectedAppointmentId}/concluir`,
        { method: "PATCH" }
      );
      if (!response.ok) throw new Error(await mensagemDeErro(response));
      const completed = await response.json();
      setAppointments((current) =>
        current.map((appointment) =>
          String(appointment.id) === String(selectedAppointmentId)
            ? { ...appointment, ...completed }
            : appointment
        )
      );
      showToast("Atendimento concluído e atualizado na agenda.");
    } catch (error) {
      showToast(`Não foi possível concluir o atendimento: ${error.message}`);
    } finally {
      setCompletingAppointment(false);
    }
  }

  const medicationsInUse = prescriptions.filter((item) => item.status !== "Suspenso");

  const activeAppointments = useMemo(
    () =>
      appointments.filter((appointment) => ehAgendamentoAtivo(appointment.status)),
    [appointments]
  );

  const inProgressAppointments = useMemo(
    () =>
      appointments.filter((appointment) => ehAgendamentoEmAndamento(appointment.status)),
    [appointments]
  );

  const nextAppointment = useMemo(() => {
    const ordenados = [...activeAppointments].sort((left, right) => {
      const dtLeft = new Date(obterDataAgendamento(left)).getTime();
      const dtRight = new Date(obterDataAgendamento(right)).getTime();
      if (Number.isNaN(dtLeft) && Number.isNaN(dtRight)) return 0;
      if (Number.isNaN(dtLeft)) return 1;
      if (Number.isNaN(dtRight)) return -1;
      return dtLeft - dtRight;
    });
    return ordenados[0] || null;
  }, [activeAppointments]);

  const modalidadeResumo = useMemo(() => {
    const referencia = nextAppointment || activeAppointments[0] || appointments[0] || null;
    return obterModalidadeAgendamento(referencia) || patient.modality || "Não informada";
  }, [nextAppointment, activeAppointments, appointments, patient.modality]);

  const completedAppointmentsCount = useMemo(() => {
    const concluidosAgenda = appointments.filter((appointment) => {
      const s = normalizarStatusAgendamento(appointment.status);
      return s.includes("concluid") || s.includes("finaliz") || s.includes("realiz");
    }).length;
    return Math.max(historicoVersoes.length, concluidosAgenda);
  }, [appointments, historicoVersoes.length]);

  const appointmentToComplete = inProgressAppointments.find(
    (appointment) => String(appointment.id) === String(selectedAppointmentId)
  );

  const recordCode = patient.code ||
    (isRealPatient ? `PRT-${String(id).slice(0, 6).toUpperCase()}` : `PRT-00${id}`);

  const medicamentosResumo =
    pacienteNotas.medicamentos ||
    (medicationsInUse.length
      ? medicationsInUse
          .map((m) => `${m.medicamento}${m.dose ? ` (${m.dose})` : ""}`)
          .join(", ")
      : "Não informado");

  const documentIdsAtuais = useMemo(
    () => new Set(documents.map((doc) => doc.id)),
    [documents]
  );

  return (
    <div className="page-stack pep-page">
      <header className="record-page-heading">
        <div>
          <button type="button" className="record-back-link" onClick={() => navigate(-1)}>
            ← Voltar aos pacientes
          </button>
          <p className="record-eyebrow">PRONTUÁRIO ELETRÔNICO</p>
          <h1>Ficha clínica</h1>
          <p className="record-heading-description">
            Informações clínicas, consultas e documentos em um só lugar.
          </p>
        </div>
        <div className={`record-save-state ${hasChanges ? "is-dirty" : ""}`}>
          <span className="record-save-dot" />
          {loading
            ? "Carregando prontuário"
            : hasChanges
              ? "Alterações não salvas"
              : "Ficha clínica"}
        </div>
      </header>

      <section className="patient-overview record-patient-overview pep-patient-header">
        <div className="patient-overview-main">
          <div className="patient-large-avatar doctor-uniform-avatar">
            {patient.initials || obterIniciais(patient.name)}
          </div>
          <div className="pep-patient-primary">
            <div className="patient-name-row">
              <h3>{patient.name}</h3>
              <span className="pep-patient-status">
                <span />{patient.ativo === false ? "Inativo" : "Ativo"}
              </span>
            </div>
            <div className="pep-patient-identifiers">
              <span>Prontuário <strong>{recordCode}</strong></span>
              <span>CPF <strong>{formatarCpf(patient.cpf)}</strong></span>
              <span>
                {age !== null ? `${age} anos` : "Idade não informada"}
                {patient.data_nascimento ? ` · ${new Date(`${patient.data_nascimento}T00:00:00`).toLocaleDateString("pt-BR")}` : ""}
              </span>
              <span>
                Sexo <strong>{patient.sexo === "FEMININO" ? "Feminino" : patient.sexo === "MASCULINO" ? "Masculino" : patient.sexo || "Não informado"}</strong>
              </span>
            </div>
          </div>
        </div>
        <div className="pep-patient-contact">
          <span>Contato</span>
          <strong>{patient.telefone_principal || "Telefone não informado"}</strong>
          <small>{patient.email || "E-mail não informado"}</small>
        </div>
      </section>

      {isRealPatient && (
        <Card
          title="Finalizar atendimento"
          description="Conclua o atendimento em andamento e atualize seu status na agenda."
        >
          <div className="pep-complete-action">
            {inProgressAppointments.length > 0 && (
              <label>
                <span className="visually-hidden">Atendimento em andamento para concluir</span>
                <select
                  className="form-input"
                  value={selectedAppointmentId}
                  onChange={(event) => setSelectedAppointmentId(event.target.value)}
                  aria-label="Selecionar atendimento em andamento para concluir"
                >
                  <option value="">Selecione o atendimento em andamento</option>
                  {inProgressAppointments.map((appointment) => (
                    <option key={appointment.id} value={appointment.id}>
                      {formatarDataHora(obterDataAgendamento(appointment))} · {appointment.status}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <Btn
              variant="secondary"
              onClick={concluirAtendimento}
              disabled={
                !appointmentToComplete ||
                completingAppointment ||
                loading ||
                hasChanges
              }
              title={hasChanges ? "Salve o prontuário antes de concluir." : undefined}
            >
              {completingAppointment ? "Concluindo..." : "✓ Concluir atendimento"}
            </Btn>
            <small>
              {hasChanges
                ? "Salve as alterações antes de concluir."
                : inProgressAppointments.length
                  ? "Apenas atendimentos em andamento podem ser concluídos."
                  : appointmentsError || "Nenhum atendimento em andamento para concluir."}
            </small>
          </div>
        </Card>
      )}

      {loadError && (
        <div className="record-notice record-notice-error" role="alert">
          <strong>Não foi possível carregar o prontuário</strong><span>{loadError}</span>
        </div>
      )}
      {draftRestored && (
        <div className="record-notice record-notice-info" role="status">
          Rascunho recuperado desta sessão. Revise as informações antes de registrar uma nova consulta.
        </div>
      )}

      <nav className="pep-tabs" role="tablist" aria-label="Seções do prontuário">
        {ABAS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            className={`pep-tab ${activeTab === tab.id ? "pep-tab-active" : ""}`}
            aria-selected={activeTab === tab.id}
            id={`pep-tab-${tab.id}`}
            aria-controls="pep-tab-panel"
            onClick={() => setActiveTab(tab.id)}
          >
            <span aria-hidden="true">{tab.icon}</span>{tab.label}
          </button>
        ))}
      </nav>

      <div
        className="pep-panel-shell"
        id="pep-tab-panel"
        role="tabpanel"
        aria-labelledby={`pep-tab-${activeTab}`}
        tabIndex={0}
      >
        {activeTab === "visao-geral" && (
          <div
            className="pep-tab-content"
            style={{
              display: "grid",
              gridTemplateColumns: "minmax(240px, 320px) minmax(0, 1fr)",
              gap: "16px",
              alignItems: "stretch",
            }}
          >
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "16px",
              }}
            >
              <div
                className="pep-stat-card"
                role="button"
                tabIndex={0}
                style={{ cursor: "pointer", flex: 1 }}
                onClick={() => setActiveTab("historico-consultas")}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") setActiveTab("historico-consultas"); }}
              >
                <span>Consultas agendadas</span>
                <strong>{activeAppointments.length}</strong>
                <small>Agendadas ou em andamento</small>
              </div>
              <div
                className="pep-stat-card"
                role="button"
                tabIndex={0}
                style={{ cursor: "pointer", flex: 1 }}
                onClick={() => setActiveTab("historico-consultas")}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") setActiveTab("historico-consultas"); }}
              >
                <span>Consultas realizadas</span>
                <strong>{completedAppointmentsCount}</strong>
                <small>Ver histórico de consultas</small>
              </div>
              <div
                className="pep-stat-card"
                role="button"
                tabIndex={0}
                style={{ cursor: "pointer", flex: 1 }}
                onClick={() => setActiveTab("prescricoes")}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") setActiveTab("prescricoes"); }}
              >
                <span>Medicamentos em uso</span>
                <strong>{medicationsInUse.length}</strong>
                <small>Abrir aba Prescrições</small>
              </div>
            </div>

            <div style={{ height: "100%" }}>
              <Card
                title="Resumo clínico"
                description="Dados da ficha, alergias, condições crônicas, medicamentos e cuidados"
                action={
                  !editandoNotas ? (
                    <button type="button" className="pep-text-button" onClick={abrirEdicaoNotas}>
                      Editar
                    </button>
                  ) : null
                }
              >
                {editandoNotas ? (
                  <form className="pep-form-grid" onSubmit={salvarNotasPaciente}>
                    <FormTextArea
                      id="notas-alergias"
                      label="Alergias"
                      value={rascunhoNotas.alergias}
                      onChange={(value) => setRascunhoNotas((cur) => ({ ...cur, alergias: value }))}
                      placeholder="Ex.: Dipirona, penicilina ou sem alergias conhecidas"
                    />
                    <FormTextArea
                      id="notas-doencas"
                      label="Doenças preexistentes"
                      value={rascunhoNotas.doencas}
                      onChange={(value) => setRascunhoNotas((cur) => ({ ...cur, doencas: value }))}
                      placeholder="Ex.: Hipertensão, diabetes, disfonia orgânica"
                    />
                    <FormTextArea
                      id="notas-medicamentos"
                      label="Medicamentos em uso"
                      value={rascunhoNotas.medicamentos}
                      onChange={(value) => setRascunhoNotas((cur) => ({ ...cur, medicamentos: value }))}
                      placeholder="Medicamentos contínuos ou suplementos relatados"
                    />
                    <FormTextArea
                      id="notas-restricoes"
                      label="Restrições e cuidados"
                      value={rascunhoNotas.restricoes}
                      onChange={(value) => setRascunhoNotas((cur) => ({ ...cur, restricoes: value }))}
                      placeholder="Cuidados especiais, restrições alimentares ou observações"
                    />
                    <div className="pep-form-actions pep-form-field-wide">
                      <span />
                      <div className="pep-row-actions">
                        <button type="button" className="pep-text-button" onClick={() => setEditandoNotas(false)}>
                          Cancelar
                        </button>
                        <Btn type="submit">Salvar informações</Btn>
                      </div>
                    </div>
                  </form>
                ) : (
                  <div className="pep-summary-grid">
                    <div><small>Especialidade</small><strong>{patient.specialty || "Não informada"}</strong></div>
                    <div><small>Modalidade</small><strong>{modalidadeResumo}</strong></div>
                    <div><small>Profissional</small><strong>{professionalName}</strong></div>
                    <div>
                      <small>Próxima consulta</small>
                      <strong>
                        {nextAppointment
                          ? formatarDataHora(obterDataAgendamento(nextAppointment))
                          : "Não informada"}
                      </strong>
                    </div>
                    <div><small>Alergias</small><strong>{pacienteNotas.alergias || "Não informado — confirmar com o paciente"}</strong></div>
                    <div><small>Doenças preexistentes</small><strong>{pacienteNotas.doencas || "Não informado"}</strong></div>
                    <div><small>Medicamentos em uso</small><strong>{medicamentosResumo}</strong></div>
                    <div><small>Restrições e cuidados</small><strong>{pacienteNotas.restricoes || "Não informado"}</strong></div>
                    <div>
                      <small>Contato de emergência</small>
                      <strong>{formatarContatoEmergencia(patient.contato_emergencia)}</strong>
                    </div>
                  </div>
                )}
              </Card>
            </div>
          </div>
        )}

        {activeTab === "registrar-consulta" && (
          <div className="pep-tab-content">
            <Card
              title="Registrar consulta"
              description="Preencha os campos clínicos da consulta. Observações adicionais são opcionais."
            >
              <form className="pep-form-grid" onSubmit={handleRegistrarConsulta}>
                <FormTextArea
                  id="consulta-anamnese"
                  label="Anamnese"
                  value={consultaForm.anamnese}
                  onChange={(value) => setConsultaForm((cur) => ({ ...cur, anamnese: value }))}
                  placeholder="Queixa principal, história clínica e relatos do paciente"
                />
                <FormTextArea
                  id="consulta-avaliacao"
                  label="Avaliação"
                  value={consultaForm.avaliacao}
                  onChange={(value) => setConsultaForm((cur) => ({ ...cur, avaliacao: value }))}
                  placeholder="Avaliação clínica do atendimento"
                />
                <FormTextArea
                  id="consulta-diagnostico"
                  label="Diagnóstico"
                  value={consultaForm.diagnostico}
                  onChange={(value) => setConsultaForm((cur) => ({ ...cur, diagnostico: value }))}
                  placeholder="Hipótese diagnóstica ou diagnóstico clínico"
                />
                <FormTextArea
                  id="consulta-conduta"
                  label="Conduta"
                  value={consultaForm.conduta}
                  onChange={(value) => setConsultaForm((cur) => ({ ...cur, conduta: value }))}
                  placeholder="Conduta terapêutica, orientações e plano de acompanhamento"
                />
                <FormTextArea
                  id="consulta-observacoes"
                  label="Observações adicionais (opcional)"
                  value={consultaForm.observacoes}
                  onChange={(value) => setConsultaForm((cur) => ({ ...cur, observacoes: value }))}
                  placeholder="Opcional — anotações complementares do atendimento"
                />
                <div className="pep-form-actions pep-form-field-wide">
                  <span>Profissional: {professionalName}</span>
                  <div className="pep-row-actions">
                    <button type="button" className="pep-text-button" onClick={handleCancelarConsulta} disabled={consultaSaving}>
                      Cancelar
                    </button>
                    <Btn type="submit" disabled={consultaSaving || !isRealPatient}>
                      {consultaSaving ? "Registrando..." : "Registrar"}
                    </Btn>
                  </div>
                </div>
              </form>
            </Card>
          </div>
        )}

        {activeTab === "historico-consultas" && (
          <div className="pep-tab-content">
            {historicoError && (
              <div className="record-notice record-notice-error" role="alert">
                <strong>Erro ao carregar histórico</strong>
                <span>{historicoError}</span>
              </div>
            )}
            <Card
              title="Histórico de consultas"
              description="Registros realizados com data, hora e campos preenchidos."
            >
              {historicoLoading ? (
                <div className="pep-empty-state"><strong>Carregando histórico...</strong></div>
              ) : historicoVersoes.length ? (
                <div className="pep-medication-list">
                  {historicoVersoes.map((item) => {
                    const { avaliacao, observacoes } = extrairAvaliacaoEObservacoes(item.evolucao);
                    return (
                      <div className="pep-medication-row" key={item.id || item.numero}>
                        <div className="pep-medication-copy">
                          <strong>
                            {item.criado_em ? new Date(item.criado_em).toLocaleString("pt-BR") : "Data não informada"}
                          </strong>
                          {item.anamnese && <p><small><strong>Anamnese:</strong> {item.anamnese}</small></p>}
                          {avaliacao && <p><small><strong>Avaliação:</strong> {avaliacao}</small></p>}
                          {observacoes && <p><small><strong>Observações adicionais:</strong> {observacoes}</small></p>}
                          {item.diagnostico && <p><small><strong>Diagnóstico:</strong> {item.diagnostico}</small></p>}
                          {item.conduta && <p><small><strong>Conduta:</strong> {item.conduta}</small></p>}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="pep-empty-state">
                  <strong>Nenhuma consulta registrada ainda</strong>
                  <p>Use a aba "Registrar consulta" para criar o primeiro registro.</p>
                </div>
              )}
            </Card>
          </div>
        )}

        {activeTab === "prescricoes" && (
          <div className="pep-tab-content">
            <Card
              title="Nova prescrição"
              description="Cadastre o medicamento prescrito. O anexo de receita é opcional."
            >
              <form className="pep-form-grid" onSubmit={registrarPrescricaoReal}>
                <FormField
                  id="rx-name"
                  label="Medicamento"
                  value={prescriptionForm.medicamento}
                  onChange={(value) => setPrescriptionForm((cur) => ({ ...cur, medicamento: value }))}
                  placeholder="Nome do medicamento"
                  required
                />
                <FormField
                  id="rx-dose"
                  label="Dosagem"
                  value={prescriptionForm.dose}
                  onChange={(value) => setPrescriptionForm((cur) => ({ ...cur, dose: value }))}
                  placeholder="Ex.: 10 mg"
                />
                <FormField
                  id="rx-frequency"
                  label="Frequência"
                  value={prescriptionForm.frequencia}
                  onChange={(value) => setPrescriptionForm((cur) => ({ ...cur, frequencia: value }))}
                  placeholder="Ex.: 1x ao dia"
                />
                <label className="pep-form-field" htmlFor="rx-file">
                  <span>Arquivo da prescrição (opcional — PDF ou imagem)</span>
                  <input
                    key={rxInputKey}
                    id="rx-file"
                    type="file"
                    accept="application/pdf,image/png,image/jpeg,image/*"
                    className="form-input"
                    onChange={(e) => setRxFile(e.target.files?.[0] || null)}
                  />
                </label>
                <div className="pep-form-actions pep-form-field-wide">
                  <span>Prescritor: {professionalName}</span>
                  <Btn type="submit" disabled={rxSaving || !isRealPatient}>
                    {rxSaving ? "Registrando..." : "Registrar prescrição"}
                  </Btn>
                </div>
              </form>
            </Card>

            <Card
              title="Prescrições de medicamentos"
              description="Medicamentos prescritos para o paciente, com ou sem anexo."
            >
              {prescriptions.length ? (
                <div className="pep-medication-list">
                  {prescriptions.map((item) => {
                    const suspenso = item.status === "Suspenso";
                    const anexoDisponivel =
                      item.anexo?.id && documentIdsAtuais.has(item.anexo.id);
                    return (
                      <div className="pep-medication-row" key={item.id}>
                        <div className="pep-medication-copy">
                          <strong>
                            {item.medicamento}
                            {item.dose ? ` · ${item.dose}` : ""}
                          </strong>
                          <p>
                            <small>
                              <strong>Status:</strong> {suspenso ? "Suspenso" : "Em uso"}
                            </small>
                          </p>
                          {item.frequencia && (
                            <p><small><strong>Frequência:</strong> {item.frequencia}</small></p>
                          )}
                          <p>
                            <small>
                              {item.prescritor ? `Prescritor: ${item.prescritor}` : ""}
                              {item.registroProfissional ? ` · ${item.registroProfissional}` : ""}
                              {item.criadoEm ? ` · ${formatarDataHora(item.criadoEm)}` : ""}
                            </small>
                          </p>
                          <p>
                            <small>
                              {anexoDisponivel && item.anexo?.exibirNaLista !== false
                                ? `Anexo: ${item.anexo.nome_arquivo}`
                                : item.anexo?.id && item.anexo?.exibirNaLista === false
                                  ? "Receita digital liberada ao paciente (sem anexo manual)"
                                  : item.anexo?.nome_arquivo
                                    ? `Anexo removido (${item.anexo.nome_arquivo})`
                                    : "Sem anexo"}
                            </small>
                          </p>
                        </div>
                        <div className="pep-row-actions">
                          {item.anexo?.id && (
                            <button
                              type="button"
                              className="pep-text-button"
                              onClick={() => abrirDocumento({ id: item.anexo.id })}
                            >
                              {item.anexo?.exibirNaLista === false ? "Ver receita" : "Abrir anexo"}
                            </button>
                          )}
                          <button
                            type="button"
                            className="pep-text-button"
                            onClick={() => alternarStatusPrescricao(item.id)}
                          >
                            {suspenso ? "Reativar" : "Suspender"}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="pep-empty-state">
                  <strong>Nenhuma prescrição registrada ainda</strong>
                  <p>Preencha o formulário acima para adicionar medicamentos à lista.</p>
                </div>
              )}
            </Card>
          </div>
        )}

        {activeTab === "documentos" && (
          <div className="pep-tab-content">
            <Card title="Documentos e anexos" description="Arquivos PDF e imagens vinculados ao paciente">
              {isRealPatient && (
                <form className="pep-document-form" onSubmit={anexarDocumento}>
                  <div className="pep-form-grid">
                    <label className="pep-form-field" htmlFor="document-type">
                      <span>Categoria</span>
                      <select
                        id="document-type"
                        className="form-input"
                        value={documentForm.tipo}
                        onChange={(event) => setDocumentForm((current) => ({ ...current, tipo: event.target.value }))}
                      >
                        <option value="exame">Exame</option>
                        <option value="laudo">Laudo médico</option>
                        <option value="receita">Receita</option>
                        <option value="anexo">Outro anexo</option>
                      </select>
                    </label>
                    <FormField
                      id="document-title"
                      label="Título"
                      value={documentForm.titulo}
                      onChange={(value) => setDocumentForm((current) => ({ ...current, titulo: value }))}
                      placeholder="Título do documento"
                    />
                    <FormTextArea
                      id="document-description"
                      label="Descrição"
                      value={documentForm.descricao}
                      onChange={(value) => setDocumentForm((current) => ({ ...current, descricao: value }))}
                      placeholder="Descrição opcional"
                      rows={2}
                    />
                    <label className="pep-form-field pep-file-picker" htmlFor="document-file">
                      <span>Selecionar arquivo · PDF, PNG ou JPEG · até 10 MB</span>
                      <input id="document-file" name="arquivo" type="file" accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg" required />
                    </label>
                    <div className="pep-form-actions pep-form-field-wide">
                      <Btn type="submit" disabled={uploading}>{uploading ? "Enviando..." : "Anexar documento"}</Btn>
                    </div>
                  </div>
                </form>
              )}
              {documentsError && <div className="record-notice record-notice-error" role="alert">{documentsError}</div>}
              {documents.length ? (
                <div className="pep-document-list">
                  {documents.map((document) => (
                    <div className="pep-document-row" key={document.id}>
                      <span className="file-icon">▧</span>
                      <div>
                        <strong>{document.titulo}</strong>
                        <small>{document.tipo} · {formatarDataHora(document.criado_em)} · {document.nome_arquivo}</small>
                        <small>{document.descricao || document.status || "Documento clínico"}</small>
                      </div>
                      <div className="pep-row-actions">
                        <button type="button" className="pep-text-button" onClick={() => abrirDocumento(document)}>
                          Abrir
                        </button>
                        <button
                          type="button"
                          className="pep-text-button"
                          disabled={deletingDocId === document.id}
                          onClick={() => removerDocumento(document)}
                        >
                          {deletingDocId === document.id ? "Removendo..." : "Remover"}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                !documentsError && (
                  <div className="pep-empty-state">
                    <span>▧</span>
                    <strong>Nenhum documento anexado</strong>
                    <p>Adicione PDFs ou imagens para relacioná-los ao paciente.</p>
                  </div>
                )
              )}
            </Card>
          </div>
        )}
      </div>

      {hasChanges && (
        <div className="pep-sticky-save">
          <span>Você tem alterações clínicas não salvas.</span>
          <Btn onClick={salvarProntuario} disabled={saving || loading || Boolean(loadError) || !isRealPatient}>
            {saving ? "Salvando..." : recordId ? "Registrar consulta" : "Salvar prontuário"}
          </Btn>
        </div>
      )}
    </div>
  );
}

function FormField({ id, label, value, onChange, placeholder, type = "text", required = false }) {
  return (
    <label className="pep-form-field" htmlFor={id}>
      <span>{label}</span>
      <input
        id={id}
        type={type}
        className="form-input"
        value={value || ""}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        required={required}
      />
    </label>
  );
}

function FormTextArea({ id, label, value, onChange, placeholder, rows = 3 }) {
  return (
    <label className="pep-form-field pep-form-field-wide" htmlFor={id}>
      <span>{label}</span>
      <textarea
        id={id}
        className="form-input"
        rows={rows}
        value={value || ""}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
      />
    </label>
  );
}