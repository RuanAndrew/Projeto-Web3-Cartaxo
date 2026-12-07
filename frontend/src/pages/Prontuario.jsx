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

const ABAS = [
  { id: "visao-geral", label: "Visão geral", icon: "⌂" },
  { id: "anamnese", label: "Anamnese", icon: "▤" },
  { id: "evolucao", label: "Evolução", icon: "↗" },
  { id: "diagnosticos", label: "Diagnósticos", icon: "✚" },
  { id: "prescricoes", label: "Prescrições", icon: "℞" },
  { id: "exercicios", label: "Exercícios", icon: "↻" },
  { id: "exames", label: "Exames", icon: "⌕" },
  { id: "documentos", label: "Documentos", icon: "▧" },
];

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
  { key: "cronicas", label: "Condições crônicas", placeholder: "Condições crônicas relatadas pelo paciente" },
  { key: "medicamentos", label: "Medicamentos em uso", placeholder: "Medicamentos, doses e frequência relatados" },
  { key: "cuidados", label: "Alertas e cuidados especiais", placeholder: "Restrições, riscos ou cuidados especiais relatados" },
  { key: "cardiovascular", label: "Cardiovascular", placeholder: "Sintomas ou achados relevantes" },
  { key: "respiratorio", label: "Respiratório", placeholder: "Sintomas ou achados relevantes" },
  { key: "gastrointestinal", label: "Gastrointestinal", placeholder: "Sintomas ou achados relevantes" },
  { key: "neurologico", label: "Neurológico", placeholder: "Sintomas ou achados relevantes" },
  { key: "endocrino", label: "Endócrino", placeholder: "Sintomas ou achados relevantes" },
  { key: "geniturinario", label: "Geniturinário", placeholder: "Sintomas ou achados relevantes" },
  { key: "musculoesqueletico", label: "Musculoesquelético", placeholder: "Sintomas ou achados relevantes" },
  { key: "dermatologico", label: "Dermatológico", placeholder: "Sintomas ou achados relevantes" },
  { key: "psicologico", label: "Psicológico", placeholder: "Sintomas ou achados relevantes" },
  { key: "livre", label: "Observações livres", placeholder: "Informações adicionais" },
];

const ANAMNESE_GRUPOS = [
  { id: "historia", title: "Queixa e história da doença atual", keys: ["qp", "hda", "inicio", "intensidade", "fatores", "associados"], open: true },
  { id: "antecedentes", title: "Antecedentes e informações relatadas pelo paciente", keys: ["pessoais", "familiares", "alergias", "cronicas", "medicamentos", "cuidados"] },
  { id: "habitos", title: "Hábitos de vida", keys: ["habitos"] },
  { id: "sistemas", title: "Revisão de sistemas", keys: ["cardiovascular", "respiratorio", "gastrointestinal", "neurologico", "endocrino", "geniturinario", "musculoesqueletico", "dermatologico", "psicologico"] },
  { id: "livre", title: "Observações adicionais", keys: ["livre"] },
];

const EVOLUCAO_PLACEHOLDER =
  "Descreva livremente o atendimento, as queixas atuais, achados clínicos, avaliação, conduta, orientações e plano de acompanhamento.";

const DIAGNOSTICO_FIELDS = [
  { key: "principal", label: "Diagnóstico principal", placeholder: "Descrição clínica" },
  { key: "cid10", label: "CID-10", placeholder: "Código, quando disponível" },
  { key: "secundarios", label: "Diagnósticos secundários", placeholder: "Outros diagnósticos relacionados" },
  { key: "status", label: "Status", placeholder: "Ativo, resolvido ou inativo" },
  { key: "data", label: "Data de identificação", placeholder: "Data do diagnóstico" },
  { key: "livre", label: "Observações e fundamentação", placeholder: "Achados que fundamentam a avaliação" },
];

const DEMO_PACIENTES = {
  "1": {
    name: "Ana Beatriz Lima",
    initials: "AL",
    specialty: "Otorrinolaringologia",
    modality: "Presencial",
    cpf: "123.456.789-01",
    data_nascimento: "1988-03-16",
    sexo: "FEMININO",
    telefone_principal: "(11) 99999-1234",
    tipo_sanguineo: "A+",
    convenio: "Plano demonstrativo",
    alergias: "Dipirona (relato cadastrado)",
    cronicas: "Rinite alérgica",
    risco: "Sem alerta de risco cadastrado",
    code: "PRT-001",
  },
  "2": {
    name: "Pedro Henrique Costa",
    initials: "PC",
    specialty: "Fonoaudiologia",
    modality: "Teleconsulta",
    cpf: "234.567.890-12",
    data_nascimento: "1992-08-25",
    sexo: "MASCULINO",
    telefone_principal: "(11) 98888-4321",
    tipo_sanguineo: "Não informado",
    convenio: "Não informado",
    alergias: "Não informadas",
    cronicas: "Não informadas",
    risco: "Sem alerta de risco cadastrado",
    code: "PRT-002",
  },
  "3": {
    name: "João Silva",
    initials: "JS",
    specialty: "Otorrinolaringologia",
    modality: "Teleconsulta",
    cpf: "345.678.901-23",
    data_nascimento: "1979-01-09",
    sexo: "MASCULINO",
    telefone_principal: "(11) 97777-5555",
    tipo_sanguineo: "O+",
    convenio: "Plano demonstrativo",
    alergias: "Não informadas",
    cronicas: "Não informadas",
    risco: "Confirmar informações clínicas",
    code: "PRT-003",
  },
  "4": {
    name: "Mariana Oliveira",
    initials: "MO",
    specialty: "Fonoaudiologia",
    modality: "Presencial",
    cpf: "456.789.012-34",
    data_nascimento: "1995-06-02",
    sexo: "FEMININO",
    telefone_principal: "(11) 96666-9876",
    tipo_sanguineo: "Não informado",
    convenio: "Não informado",
    alergias: "Não informadas",
    cronicas: "Não informadas",
    risco: "Sem alerta de risco cadastrado",
    code: "PRT-004",
  },
};

const DEMO_CLINICO = {
  "1": {
    diagnoses: [{ name: "Rinite alérgica", code: "J30.4", status: "Ativo" }],
    medications: [{ name: "Exemplo de medicamento", dosage: "Conforme prescrição externa", status: "Em uso" }],
    exams: [{ name: "Audiometria tonal", date: "09/11/2026", status: "Resultado disponível" }],
    vitals: [{ date: "14/11/2026 10:30", pressure: "118/76", heartRate: "72", temperature: "36,6", oxygen: "98", weight: "64", height: "164" }],
  },
  "2": {
    diagnoses: [],
    medications: [],
    exams: [],
    vitals: [],
  },
  "3": {
    diagnoses: [],
    medications: [],
    exams: [],
    vitals: [],
  },
  "4": {
    diagnoses: [],
    medications: [],
    exams: [],
    vitals: [],
  },
};

const DIAGNOSTICOS_DEMO = [
  { code: "J30.4", name: "Rinite alérgica não especificada" },
  { code: "H90.3", name: "Perda auditiva neurossensorial bilateral" },
  { code: "R49.0", name: "Disfonia" },
  { code: "J06.9", name: "Infecção aguda das vias aéreas superiores, não especificada" },
];

const PRESCRICAO_VAZIA = {
  medicamento: "",
  principio: "",
  concentracao: "",
  dose: "",
  via: "Oral",
  frequencia: "",
  duracao: "",
  quantidade: "",
  orientacoes: "",
};

const EXAME_VAZIO = { nome: "", categoria: "Laboratorial", solicitante: "", observacao: "" };
const VITAIS_VAZIOS = { pressao: "", frequencia: "", respiratoria: "", temperatura: "", saturacao: "", peso: "", altura: "", glicemia: "" };
const EXERCICIO_VAZIO = { nome: "", descricao: "", link_video: "" };
const PRESCRICAO_EXERCICIO_VAZIA = { exercicio_id: "", frequencia: "" };

function obterIniciais(nome = "") {
  const partes = String(nome)
    .trim()
    .split(/\s+/)
    .map((parte) => parte.replace(/[^A-Za-zÀ-ÿ]/g, ""))
    .filter(Boolean);
  if (partes.length === 0) return "PC";
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return `${partes[0][0]}${partes[partes.length - 1][0]}`.toUpperCase();
}

function formatarDataHora(valor) {
  if (!valor) return "Data indisponível";
  const data = new Date(valor);
  if (Number.isNaN(data.getTime())) return "Data indisponível";
  return data.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function calcularIdade(dataNascimento) {
  if (!dataNascimento) return null;
  const nascimento = new Date(`${dataNascimento}T00:00:00`);
  if (Number.isNaN(nascimento.getTime())) return null;
  const hoje = new Date();
  let idade = hoje.getFullYear() - nascimento.getFullYear();
  if (
    hoje.getMonth() < nascimento.getMonth() ||
    (hoje.getMonth() === nascimento.getMonth() &&
      hoje.getDate() < nascimento.getDate())
  ) {
    idade -= 1;
  }
  return idade >= 0 ? idade : null;
}

function formatarCpf(cpf = "") {
  const digits = String(cpf).replace(/\D/g, "");
  if (digits.length !== 11) return cpf || "Não informado";
  return digits.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
}

function criarCamposVazios(fields) {
  return Object.fromEntries(fields.map(({ key }) => [key, ""]));
}

function lerCamposEstruturados(texto, tag, fields) {
  const result = criarCamposVazios(fields);
  const prefix = `PEP|${tag}|1`;
  if (!texto) return result;
  if (!texto.startsWith(`${prefix}\n`)) {
    if (result.livre !== undefined) result.livre = texto;
    else result[fields[0]?.key] = texto;
    return result;
  }

  let activeKey = null;
  texto.split("\n").slice(1).forEach((line) => {
    const marker = line.match(/^@@([a-z0-9_]+)$/);
    if (marker && Object.prototype.hasOwnProperty.call(result, marker[1])) {
      activeKey = marker[1];
    } else if (activeKey) {
      result[activeKey] += `${result[activeKey] ? "\n" : ""}${line}`;
    }
  });
  return result;
}

function serializarCamposEstruturados(tag, fields, values) {
  if (!fields.some(({ key }) => String(values[key] || "").trim())) return "";
  return [
    `PEP|${tag}|1`,
    ...fields.flatMap(({ key }) => [`@@${key}`, String(values[key] || "").trim()]),
  ].join("\n");
}

async function fetchComSessao(url, options = {}) {
  let token = obterToken() || (await garantirSessaoValida());
  const montarHeaders = (valor) => {
    const headers = { ...(options.headers || {}) };
    const isFormData =
      typeof FormData !== "undefined" && options.body instanceof FormData;
    if (!isFormData && !headers["Content-Type"]) {
      headers["Content-Type"] = "application/json";
    }
    if (valor) headers.Authorization = `Bearer ${valor}`;
    return headers;
  };

  let response = await fetch(url, {
    ...options,
    headers: montarHeaders(token),
  });

  if (response.status === 401) {
    removerToken();
    token = await garantirSessaoValida();
    if (token) {
      response = await fetch(url, {
        ...options,
        headers: montarHeaders(token),
      });
    }
  }
  return response;
}

async function mensagemDeErro(response) {
  try {
    const body = await response.json();
    return body?.detail || body?.message || `Erro ${response.status}`;
  } catch {
    return `Erro ${response.status}`;
  }
}

function normalizarConteudo(data) {
  return Object.fromEntries(
    CAMPOS.map(({ key }) => [key, String(data?.[key] || "")])
  );
}

function FormField({ id, label, value, onChange, placeholder, type = "text", required = false, ...props }) {
  return (
    <label className="pep-form-field" htmlFor={id}>
      <span>{label}{required && <b aria-hidden="true"> *</b>}</span>
      <input
        id={id}
        className="form-input"
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        required={required}
        {...props}
      />
    </label>
  );
}

function FormTextArea({ id, label, value, onChange, placeholder, rows = 3, ...props }) {
  return (
    <label className="pep-form-field pep-form-field-wide" htmlFor={id}>
      <span>{label}</span>
      <textarea
        id={id}
        className="form-input"
        rows={rows}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        {...props}
      />
    </label>
  );
}

function VitalTrendChart({ records }) {
  const measurements = records
    .map((record) => ({
      date: record.date || record.data,
      weight: Number(String(record.weight || record.peso || "").replace(",", ".")),
    }))
    .filter((record) => Number.isFinite(record.weight) && record.weight > 0)
    .slice(0, 7)
    .reverse();

  if (measurements.length < 2) {
    return (
      <div className="pep-vitals-chart-empty">
        <strong>Evolução de peso</strong>
        <span>Registre ao menos duas medições para visualizar a tendência.</span>
      </div>
    );
  }

  const values = measurements.map((measurement) => measurement.weight);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const points = values
    .map((value, index) => {
      const x = 28 + (index * 520) / Math.max(values.length - 1, 1);
      const y = 110 - ((value - min) / range) * 78;
      return `${x},${y}`;
    })
    .join(" ");

  return (
    <div className="pep-vitals-chart">
      <div><strong>Evolução de peso</strong><small>kg · últimos registros</small></div>
      <svg viewBox="0 0 576 142" role="img" aria-label="Gráfico de evolução do peso">
        <line x1="28" y1="30" x2="548" y2="30" />
        <line x1="28" y1="70" x2="548" y2="70" />
        <line x1="28" y1="110" x2="548" y2="110" />
        <polyline points={points} />
        {values.map((value, index) => {
          const x = 28 + (index * 520) / Math.max(values.length - 1, 1);
          const y = 110 - ((value - min) / range) * 78;
          return <circle key={`${measurements[index].date}-${index}`} cx={x} cy={y} r="4" />;
        })}
      </svg>
      <div className="pep-vitals-chart-labels">
        {measurements.map((measurement, index) => (
          <span key={`${measurement.date}-${index}`}>{measurement.date || `Medição ${index + 1}`}: {measurement.weight} kg</span>
        ))}
      </div>
    </div>
  );
}

export default function Prontuario() {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const statePatient = location.state?.patient || null;
  const stateAppointmentId = location.state?.appointmentId || "";
  const demoPatient = DEMO_PACIENTES[id] || null;
  const demoData = DEMO_CLINICO[id] || null;
  const fallbackPatient = {
    name: "Paciente em atendimento",
    initials: "PC",
    specialty: "Atendimento clínico",
    modality: "Presencial",
  };
  const [patient, setPatient] = useState(statePatient || demoPatient || fallbackPatient);
  const [content, setContent] = useState(CONTEUDO_VAZIO);
  const [savedContent, setSavedContent] = useState(CONTEUDO_VAZIO);
  const [recordId, setRecordId] = useState(null);
  const [versionNumber, setVersionNumber] = useState(null);
  const [activeTab, setActiveTab] = useState("visao-geral");
  const [loading, setLoading] = useState(UUID_REGEX.test(String(id || "")));
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [draftRestored, setDraftRestored] = useState(false);
  const [documents, setDocuments] = useState([]);
  const [documentsError, setDocumentsError] = useState("");
  const [uploading, setUploading] = useState(false);
  const [appointments, setAppointments] = useState([]);
  const [appointmentsError, setAppointmentsError] = useState("");
  const [selectedAppointmentId, setSelectedAppointmentId] = useState(String(stateAppointmentId));
  const [completingAppointment, setCompletingAppointment] = useState(false);
  const [documentForm, setDocumentForm] = useState({ tipo: "exame", titulo: "", descricao: "" });
  const [vitals, setVitals] = useState(demoData?.vitals || []);
  const [vitalsForm, setVitalsForm] = useState(VITAIS_VAZIOS);
  const [prescriptions, setPrescriptions] = useState(demoData?.medications || []);
  const [prescriptionForm, setPrescriptionForm] = useState(PRESCRICAO_VAZIA);
  const [exams, setExams] = useState(demoData?.exams || []);
  const [examForm, setExamForm] = useState(EXAME_VAZIO);
  const [diagnosisSearch, setDiagnosisSearch] = useState("");
  const [exerciseCatalog, setExerciseCatalog] = useState([]);
  const [exercisePrescriptions, setExercisePrescriptions] = useState([]);
  const [exerciseLogs, setExerciseLogs] = useState({});
  const [exerciseLoading, setExerciseLoading] = useState(false);
  const [exerciseSaving, setExerciseSaving] = useState(false);
  const [exerciseError, setExerciseError] = useState("");
  const [exerciseForm, setExerciseForm] = useState(EXERCICIO_VAZIO);
  const [exercisePrescriptionForm, setExercisePrescriptionForm] = useState(PRESCRICAO_EXERCICIO_VAZIA);
  const { showToast } = useToast();

  const isRealPatient = UUID_REGEX.test(String(id || ""));
  const professional = obterUsuario();
  const professionalName = professional?.nome || professional?.nome_completo || "Profissional responsável";
  const hasChanges = useMemo(
    () => CAMPOS.some(({ key }) => content[key] !== savedContent[key]),
    [content, savedContent]
  );
  const structured = useMemo(
    () => ({
      anamnese: lerCamposEstruturados(content.anamnese, "ANAMNESE", ANAMNESE_FIELDS),
      diagnostico: lerCamposEstruturados(content.diagnostico, "DIAGNOSTICO", DIAGNOSTICO_FIELDS),
    }),
    [content]
  );
  const currentVersion = versionNumber || null;
  const draftKey = `clinica.prontuario.draft.${id}`;
  const age = calcularIdade(patient.data_nascimento);
  const bmi = useMemo(() => {
    const weight = Number(String(vitalsForm.peso).replace(",", "."));
    const height = Number(String(vitalsForm.altura).replace(",", ".")) / 100;
    if (!weight || !height) return "";
    return (weight / (height * height)).toFixed(1);
  }, [vitalsForm.altura, vitalsForm.peso]);
  const catalogMatches = (isRealPatient ? [] : DIAGNOSTICOS_DEMO).filter((diagnosis) =>
    `${diagnosis.code} ${diagnosis.name}`
      .toLocaleLowerCase("pt-BR")
      .includes(diagnosisSearch.toLocaleLowerCase("pt-BR"))
  );

  useEffect(() => {
    setPatient(statePatient || demoPatient || fallbackPatient);
    setActiveTab("visao-geral");
    setVitals(demoData?.vitals || []);
    setPrescriptions(demoData?.medications || []);
    setExams(demoData?.exams || []);
    setDocuments([]);
    setAppointments([]);
    setSelectedAppointmentId(String(stateAppointmentId));
    setVitalsForm(VITAIS_VAZIOS);
    setPrescriptionForm(PRESCRICAO_VAZIA);
    setExamForm(EXAME_VAZIO);
    setDiagnosisSearch("");
    setExerciseCatalog([]);
    setExercisePrescriptions([]);
    setExerciseLogs({});
    setExerciseError("");
    setExerciseForm(EXERCICIO_VAZIO);
    setExercisePrescriptionForm(PRESCRICAO_EXERCICIO_VAZIA);
    setContent(CONTEUDO_VAZIO);
    setSavedContent(CONTEUDO_VAZIO);
    setRecordId(null);
    setVersionNumber(null);
    setLoadError("");
    setDocumentsError("");
    setDraftRestored(false);
    setSaving(false);
    setUploading(false);
    setDocumentForm({ tipo: "exame", titulo: "", descricao: "" });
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
      } catch {
        // A ficha pode ser aberta mesmo quando os dados cadastrais estão indisponíveis.
      }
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
      return undefined;
    }

    let active = true;
    async function carregarDocumentos() {
      setDocumentsError("");
      try {
        const response = await fetchComSessao(
          `${API_URL}/documentos/paciente/${encodeURIComponent(id)}`
        );
        if (!response.ok) throw new Error(await mensagemDeErro(response));
        const data = await response.json();
        if (active) setDocuments(Array.isArray(data) ? data : []);
      } catch (error) {
        if (active) setDocumentsError(error.message || "Não foi possível carregar os documentos.");
      }
    }
    carregarDocumentos();
    return () => {
      active = false;
    };
  }, [id, isRealPatient]);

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
        if (!Array.isArray(data)) throw new Error("Formato de atendimentos inválido.");
        if (active) {
          const patientAppointments = data.filter(
            (appointment) => String(appointment.paciente_id) === String(id)
          );
          setAppointments(patientAppointments);
          if (!stateAppointmentId) {
            const currentAppointment = patientAppointments.find((appointment) => {
              const status = String(appointment.status || "").toLowerCase();
              return ["aguardando", "agendado"].includes(status);
            });
            if (currentAppointment) {
              setSelectedAppointmentId((current) =>
                current || String(currentAppointment.id)
              );
            }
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
  }, [id, isRealPatient, stateAppointmentId]);

  useEffect(() => {
    if (!isRealPatient) {
      setExerciseCatalog([]);
      setExercisePrescriptions([]);
      setExerciseLogs({});
      return undefined;
    }

    let active = true;
    async function carregarExercicios() {
      setExerciseLoading(true);
      setExerciseError("");
      try {
        const [catalogResponse, prescriptionsResponse] = await Promise.all([
          fetchComSessao(`${API_URL}/exercicios/catalogo`),
          fetchComSessao(
            `${API_URL}/exercicios/prescricoes?paciente_id=${encodeURIComponent(id)}&apenas_ativas=false`
          ),
        ]);
        if (!catalogResponse.ok) throw new Error(await mensagemDeErro(catalogResponse));
        if (!prescriptionsResponse.ok) throw new Error(await mensagemDeErro(prescriptionsResponse));
        const [catalog, exercisePrescriptions] = await Promise.all([
          catalogResponse.json(),
          prescriptionsResponse.json(),
        ]);
        if (!active) return;
        setExerciseCatalog(Array.isArray(catalog) ? catalog : []);
        const currentPrescriptions = Array.isArray(exercisePrescriptions)
          ? exercisePrescriptions
          : [];
        setExercisePrescriptions(currentPrescriptions);

        const logs = await Promise.all(
          currentPrescriptions.map(async (prescription) => {
            const response = await fetchComSessao(
              `${API_URL}/exercicios/prescricoes/${prescription.id}/registros`
            );
            if (!response.ok) throw new Error(await mensagemDeErro(response));
            const data = await response.json();
            return [prescription.id, Array.isArray(data) ? data : []];
          })
        );
        if (active) setExerciseLogs(Object.fromEntries(logs));
      } catch (error) {
        if (active) setExerciseError(error.message || "Não foi possível carregar os exercícios.");
      } finally {
        if (active) setExerciseLoading(false);
      }
    }
    carregarExercicios();
    return () => {
      active = false;
    };
  }, [id, isRealPatient]);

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

  function atualizarCampoClinico(key, value) {
    setContent((current) => ({ ...current, [key]: value }));
    setDraftRestored(false);
  }

  function atualizarCampoEstruturado(section, tag, fields, fieldKey, value) {
    const parsed = lerCamposEstruturados(content[section], tag, fields);
    const updated = { ...parsed, [fieldKey]: value };
    atualizarCampoClinico(section, serializarCamposEstruturados(tag, fields, updated));
  }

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
      setVersionNumber(currentVersionData?.numero || (creating ? 1 : (versionNumber || 1) + 1));
      setContent(nextContent);
      setSavedContent(nextContent);
      setDraftRestored(false);
      showToast(creating ? "Prontuário criado com sucesso." : "Nova versão registrada.");
    } catch (error) {
      showToast(`Não foi possível salvar: ${error.message}`);
    } finally {
      setSaving(false);
    }
  }

  function registrarSinaisVitais(event) {
    event.preventDefault();
    if (!Object.values(vitalsForm).some(Boolean)) {
      showToast("Informe ao menos um sinal vital.");
      return;
    }
    setVitals((current) => [{
      ...vitalsForm,
      imc: bmi,
      date: new Date().toLocaleString("pt-BR"),
    }, ...current]);
    setVitalsForm(VITAIS_VAZIOS);
    showToast("Sinais vitais adicionados à demonstração desta sessão.");
  }

  function adicionarPrescricao(event) {
    event.preventDefault();
    setPrescriptions((current) => [{
      ...prescriptionForm,
      name: prescriptionForm.medicamento,
      dosage: prescriptionForm.dose,
      status: "Em uso",
      date: new Date().toLocaleDateString("pt-BR"),
      id: `${Date.now()}`,
    }, ...current]);
    setPrescriptionForm(PRESCRICAO_VAZIA);
    showToast("Prescrição adicionada à demonstração desta sessão.");
  }

  function alterarStatusPrescricao(index) {
    if (!window.confirm("Deseja suspender este medicamento na demonstração?")) return;
    setPrescriptions((current) =>
      current.map((item, itemIndex) =>
        itemIndex === index ? { ...item, status: "Suspenso" } : item
      )
    );
    showToast("Status alterado apenas nesta demonstração.");
  }

  function adicionarExame(event) {
    event.preventDefault();
    setExams((current) => [{
      ...examForm,
      name: examForm.nome,
      date: new Date().toLocaleDateString("pt-BR"),
      status: "Solicitado",
      id: `${Date.now()}`,
    }, ...current]);
    setExamForm(EXAME_VAZIO);
    showToast("Exame adicionado à demonstração desta sessão.");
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
    body.append("paciente_id", id);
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

  async function criarExercicio(event) {
    event.preventDefault();
    if (!isRealPatient) {
      showToast("Cadastre o paciente antes de prescrever exercícios.");
      return;
    }
    setExerciseSaving(true);
    try {
      const response = await fetchComSessao(`${API_URL}/exercicios/catalogo`, {
        method: "POST",
        body: JSON.stringify(exerciseForm),
      });
      if (!response.ok) throw new Error(await mensagemDeErro(response));
      const exercise = await response.json();
      setExerciseCatalog((current) =>
        [...current, exercise].sort((left, right) =>
          left.nome.localeCompare(right.nome, "pt-BR")
        )
      );
      setExercisePrescriptionForm((current) => ({
        ...current,
        exercicio_id: exercise.id,
      }));
      setExerciseForm(EXERCICIO_VAZIO);
      showToast("Exercício adicionado ao catálogo.");
    } catch (error) {
      showToast(`Não foi possível cadastrar o exercício: ${error.message}`);
    } finally {
      setExerciseSaving(false);
    }
  }

  async function prescreverExercicio(event) {
    event.preventDefault();
    if (!isRealPatient) {
      showToast("Cadastre o paciente antes de prescrever exercícios.");
      return;
    }
    setExerciseSaving(true);
    try {
      const response = await fetchComSessao(`${API_URL}/exercicios/prescricoes`, {
        method: "POST",
        body: JSON.stringify({
          paciente_id: id,
          exercicio_id: exercisePrescriptionForm.exercicio_id,
          frequencia: exercisePrescriptionForm.frequencia,
        }),
      });
      if (!response.ok) throw new Error(await mensagemDeErro(response));
      const prescription = await response.json();
      setExercisePrescriptions((current) => [prescription, ...current]);
      setExerciseLogs((current) => ({ ...current, [prescription.id]: [] }));
      setExercisePrescriptionForm(PRESCRICAO_EXERCICIO_VAZIA);
      showToast("Exercício prescrito ao paciente.");
    } catch (error) {
      showToast(`Não foi possível prescrever: ${error.message}`);
    } finally {
      setExerciseSaving(false);
    }
  }

  async function alterarStatusExercicio(prescription) {
    const active = !prescription.ativa;
    const action = active ? "reativar" : "suspender";
    if (!window.confirm(`Deseja ${action} esta prescrição de exercício?`)) return;
    try {
      const response = await fetchComSessao(
        `${API_URL}/exercicios/prescricoes/${prescription.id}`,
        {
          method: "PATCH",
          body: JSON.stringify({ ativa: active }),
        }
      );
      if (!response.ok) throw new Error(await mensagemDeErro(response));
      const updated = await response.json();
      setExercisePrescriptions((current) =>
        current.map((item) => item.id === updated.id ? updated : item)
      );
      showToast(active ? "Prescrição reativada." : "Prescrição suspensa.");
    } catch (error) {
      showToast(`Não foi possível alterar a prescrição: ${error.message}`);
    }
  }

  const diagnosisItems = useMemo(() => {
    const parsed = structured.diagnostico;
    if (parsed.principal || parsed.cid10) {
      return [{ name: parsed.principal || "Diagnóstico", code: parsed.cid10, status: parsed.status || "Ativo" }];
    }
    return demoData?.diagnoses || [];
  }, [demoData, structured.diagnostico]);

  const medicationsInUse = prescriptions.filter((item) => item.status !== "Suspenso");
  const latestVitals = vitals[0] || null;
  const nextAppointment = appointments
    .filter((appointment) =>
      new Date(appointment.data_hora).getTime() >= Date.now() &&
      !["cancelado", "concluido", "nao_compareceu"].includes(
        String(appointment.status || "").toLowerCase()
      )
    )
    .sort((left, right) => new Date(left.data_hora) - new Date(right.data_hora))[0];
  const openAppointments = appointments.filter((appointment) => {
    const status = String(appointment.status || "").toLowerCase();
    return ["agendado", "aguardando"].includes(status);
  });
  const appointmentToComplete = openAppointments.find(
    (appointment) => String(appointment.id) === String(selectedAppointmentId)
  );
  const allergyInfo =
    structured.anamnese.alergias || patient.alergias || "Não informado — confirmar com o paciente";
  const chronicInfo =
    structured.anamnese.cronicas || patient.cronicas || "Não informado";
  const medicationInfo =
    structured.anamnese.medicamentos || patient.medicamentos || "Não informado";
  const careInfo =
    structured.anamnese.cuidados || patient.risco || "Não informado";
  const recordCode = patient.code ||
    (isRealPatient ? `PRT-${String(id).slice(0, 6).toUpperCase()}` : `PRT-00${id}`);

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
            Informações clínicas, exercícios e documentos em um só lugar.
          </p>
        </div>
        <div className={`record-save-state ${hasChanges ? "is-dirty" : ""}`}>
          <span className="record-save-dot" />
          {loading
            ? "Carregando prontuário"
            : hasChanges
              ? "Alterações não salvas"
              : currentVersion
                ? `Versão ${currentVersion} salva`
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
              <span>Sexo <strong>{patient.sexo === "FEMININO" ? "Feminino" : patient.sexo === "MASCULINO" ? "Masculino" : patient.sexo || "Não informado"}</strong></span>
            </div>
          </div>
        </div>
        <div className="pep-patient-contact">
          <span>Contato</span>
          <strong>{patient.telefone_principal || "Telefone não informado"}</strong>
          <small>{patient.email || "E-mail não informado"}</small>
        </div>
        <div className="pep-patient-plan">
          <span>Convênio / plano</span>
          <strong>{patient.convenio || "Não informado"}</strong>
          <small>Tipo sanguíneo: {patient.tipo_sanguineo || "Não informado"}</small>
        </div>
      </section>

      {!isRealPatient && (
        <div className="record-notice record-notice-warning pep-demo-notice" role="status">
          <strong>Dados fictícios para demonstração</strong>
          <span>
            Informações de saúde de exemplo não representam dados reais. Alterações
            nas áreas demonstrativas não são gravadas no prontuário do servidor.
          </span>
        </div>
      )}

      <section className="pep-alert-strip" aria-label="Alertas clínicos do paciente">
        <div className="pep-alert-heading">
          <span aria-hidden="true">!</span>
          <strong>Informações importantes</strong>
        </div>
        <div className={`pep-alert-item ${allergyInfo !== "Não informado — confirmar com o paciente" && allergyInfo !== "Não informadas" ? "pep-alert-critical" : ""}`}>
          <span aria-hidden="true">⚠</span>
          <div><small>Alergias</small><strong>{allergyInfo}</strong></div>
        </div>
        <div className="pep-alert-item">
          <span aria-hidden="true">＋</span>
          <div><small>Condições crônicas</small><strong>{chronicInfo}</strong></div>
        </div>
        <div className="pep-alert-item">
          <span aria-hidden="true">◇</span>
          <div><small>Risco / cuidados</small><strong>{careInfo}</strong></div>
        </div>
        <div className="pep-alert-item">
          <span aria-hidden="true">◷</span>
          <div><small>Prontuário</small><strong>{currentVersion ? `Versão ${currentVersion}` : "Sem registro clínico"}</strong></div>
        </div>
      </section>

      {isRealPatient && (
        <Card
          title="Finalizar atendimento"
          description="Conclua o atendimento atual e atualize seu status na agenda."
        >
          <div className="pep-complete-action">
            {openAppointments.length > 0 && (
              <label>
                <span className="visually-hidden">Atendimento para concluir</span>
                <select
                  className="form-input"
                  value={selectedAppointmentId}
                  onChange={(event) => setSelectedAppointmentId(event.target.value)}
                  aria-label="Selecionar atendimento para concluir"
                >
                  <option value="">Selecione o atendimento</option>
                  {openAppointments.map((appointment) => (
                    <option key={appointment.id} value={appointment.id}>
                      {formatarDataHora(appointment.data_hora)} · {appointment.status}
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
                : openAppointments.length
                  ? "O atendimento selecionado será atualizado na agenda."
                  : appointmentsError || "Nenhum atendimento aberto para concluir."}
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
          Rascunho recuperado desta sessão. Revise as informações antes de registrar uma nova versão.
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
        <div className="pep-tab-content">
          <div className="pep-stat-grid">
            <div className="pep-stat-card"><span>Consultas agendadas</span><strong>{appointments.filter((appointment) => ["agendado", "aguardando"].includes(String(appointment.status || "").toLowerCase())).length}</strong><small>Em aberto na agenda</small></div>
            <div className="pep-stat-card"><span>Diagnósticos ativos</span><strong>{diagnosisItems.filter((item) => item.status === "Ativo").length}</strong><small>Registros do prontuário</small></div>
            <div className="pep-stat-card"><span>Medicamentos em uso</span><strong>{medicationsInUse.length}</strong><small>Inclui itens demonstrativos</small></div>
            <div className="pep-stat-card"><span>Exames registrados</span><strong>{exams.length + documents.filter((item) => item.tipo === "exame").length}</strong><small>Solicitações e documentos</small></div>
          </div>

          <div className="pep-overview-grid">
            <Card title="Resumo clínico" description="Dados disponíveis para esta ficha">
              <div className="pep-summary-grid">
                <div><small>Especialidade</small><strong>{patient.specialty || "Não informada"}</strong></div>
                <div><small>Modalidade</small><strong>{patient.modality || "Não informada"}</strong></div>
                <div><small>Profissional</small><strong>{professionalName}</strong></div>
                <div><small>Próxima consulta</small><strong>{nextAppointment ? formatarDataHora(nextAppointment.data_hora) : "Não informada"}</strong></div>
                <div><small>Alergias</small><strong>{allergyInfo}</strong></div>
                <div><small>Doenças preexistentes</small><strong>{chronicInfo}</strong></div>
              </div>
            </Card>
            <Card title="Informações importantes relatadas pelo paciente" description="Alergias, condições crônicas, medicamentos e cuidados especiais">
              <div className="pep-important-info">
                {[
                  ["Alergias", allergyInfo],
                  ["Condições crônicas", chronicInfo],
                  ["Medicamentos em uso", medicationInfo],
                  ["Restrições e cuidados", careInfo],
                ].map(([label, value]) => (
                  <div key={label}><small>{label}</small><strong>{value}</strong></div>
                ))}
              </div>
              <p className="pep-persist-note">
                Registre ou atualize as informações confirmadas com o paciente na aba Anamnese.
              </p>
            </Card>
            <Card title="Diagnósticos ativos" description="Resumo do histórico">
              {diagnosisItems.length ? (
                <div className="pep-list">
                  {diagnosisItems.map((item, index) => (
                    <div className="pep-list-row" key={`${item.code}-${index}`}>
                      <span className="pep-icon-badge">✚</span>
                      <div><strong>{item.name}</strong><small>{item.code ? `CID-10 ${item.code} · ` : ""}{item.status}</small></div>
                    </div>
                  ))}
                </div>
              ) : <div className="pep-empty-inline">Nenhum diagnóstico informado.</div>}
            </Card>
            <Card title="Medicamentos em uso" description="Confira orientações e situação">
              {medicationsInUse.length ? (
                <div className="pep-list">
                  {medicationsInUse.slice(0, 4).map((item, index) => (
                    <div className="pep-list-row" key={`${item.name}-${index}`}>
                      <span className="pep-icon-badge">℞</span>
                      <div><strong>{item.name}</strong><small>{item.dosage || item.concentracao || "Posologia não informada"} · {item.status || "Em uso"}</small></div>
                    </div>
                  ))}
                </div>
              ) : <div className="pep-empty-inline">Nenhum medicamento em uso informado.</div>}
            </Card>
          </div>

          <Card title="Sinais vitais recentes" description="IMC calculado automaticamente ao registrar peso e altura" className="pep-vitals-card">
            <div id="pep-vitals">
              <VitalTrendChart records={vitals} />
              {latestVitals ? (
                <div className="pep-vitals-summary">
                  {[
                    ["Pressão arterial", latestVitals.pressure || latestVitals.pressao, "mmHg"],
                    ["Frequência cardíaca", latestVitals.heartRate || latestVitals.frequencia, "bpm"],
                    ["Temperatura", latestVitals.temperature || latestVitals.temperatura, "°C"],
                    ["Saturação O₂", latestVitals.oxygen || latestVitals.saturacao, "%"],
                    ["Peso", latestVitals.weight || latestVitals.peso, "kg"],
                    ["Altura", latestVitals.height || latestVitals.altura, "cm"],
                    ["IMC", latestVitals.imc, "kg/m²"],
                  ].map(([label, value, unit]) => (
                    <div className="pep-vital-value" key={label}>
                      <small>{label}</small><strong>{value ? `${value} ${unit}` : "Não registrado"}</strong>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="pep-empty-inline">Ainda não há sinais vitais registrados.</div>
              )}
              <details className="pep-inline-form">
                <summary>＋ Registrar sinais vitais</summary>
                <form className="pep-form-grid" onSubmit={registrarSinaisVitais}>
                  <FormField id="vital-pressure" label="Pressão arterial (mmHg)" value={vitalsForm.pressao} onChange={(value) => setVitalsForm((current) => ({ ...current, pressao: value }))} placeholder="120/80" />
                  <FormField id="vital-heart" label="Frequência cardíaca (bpm)" type="number" value={vitalsForm.frequencia} onChange={(value) => setVitalsForm((current) => ({ ...current, frequencia: value }))} placeholder="72" />
                  <FormField id="vital-respiratory" label="Frequência respiratória (irpm)" type="number" value={vitalsForm.respiratoria} onChange={(value) => setVitalsForm((current) => ({ ...current, respiratoria: value }))} placeholder="16" />
                  <FormField id="vital-temperature" label="Temperatura (°C)" type="number" step="0.1" value={vitalsForm.temperatura} onChange={(value) => setVitalsForm((current) => ({ ...current, temperatura: value }))} placeholder="36,5" />
                  <FormField id="vital-oxygen" label="Saturação O₂ (%)" type="number" value={vitalsForm.saturacao} onChange={(value) => setVitalsForm((current) => ({ ...current, saturacao: value }))} placeholder="98" />
                  <FormField id="vital-weight" label="Peso (kg)" type="number" step="0.1" value={vitalsForm.peso} onChange={(value) => setVitalsForm((current) => ({ ...current, peso: value }))} placeholder="70" />
                  <FormField id="vital-height" label="Altura (cm)" type="number" value={vitalsForm.altura} onChange={(value) => setVitalsForm((current) => ({ ...current, altura: value }))} placeholder="170" />
                  <FormField id="vital-glucose" label="Glicemia (mg/dL)" type="number" value={vitalsForm.glicemia} onChange={(value) => setVitalsForm((current) => ({ ...current, glicemia: value }))} placeholder="Opcional" />
                  <div className="pep-form-actions pep-form-field-wide">
                    <span>{bmi ? `IMC calculado: ${bmi} kg/m²` : "Informe peso e altura para calcular o IMC."}</span>
                    <Btn type="submit">Adicionar à ficha</Btn>
                  </div>
                </form>
              </details>
              <div className="pep-demo-footnote">Os sinais vitais adicionados aqui são demonstrativos e não são enviados ao servidor.</div>
            </div>
          </Card>
        </div>
      )}

      {activeTab === "anamnese" && (
        <div className="pep-tab-content">
          <Card title="Anamnese" description="Identificação da consulta e coleta estruturada da história clínica">
            <div className="pep-encounter-meta">
              <div><small>Data e horário</small><strong>{new Date().toLocaleString("pt-BR")}</strong></div>
              <div><small>Profissional responsável</small><strong>{professionalName}</strong></div>
              <div><small>Especialidade</small><strong>{patient.specialty || "Não informada"}</strong></div>
              <div><small>Modalidade</small><strong>{patient.modality || "Não informada"}</strong></div>
            </div>
            <p className="pep-persist-note">Os campos desta anamnese são organizados no registro clínico versionado.</p>
            <div className="pep-anamnesis-groups">
              {ANAMNESE_GRUPOS.map((group) => (
                <details className="pep-anamnesis-group" key={group.id} defaultOpen={group.open}>
                  <summary>{group.title}<span>{group.keys.length} campos</span></summary>
                  <div className="pep-form-grid">
                    {group.keys.map((key) => {
                      const field = ANAMNESE_FIELDS.find((item) => item.key === key);
                      return (
                        <FormTextArea
                          key={field.key}
                          id={`anamnesis-${field.key}`}
                          label={field.label}
                          value={structured.anamnese[field.key]}
                          onChange={(value) => atualizarCampoEstruturado("anamnese", "ANAMNESE", ANAMNESE_FIELDS, field.key, value)}
                          placeholder={field.placeholder}
                          rows={["hda", "pessoais", "familiares", "livre"].includes(field.key) ? 4 : 3}
                        />
                      );
                    })}
                  </div>
                </details>
              ))}
            </div>
            <RecordSaveBar hasChanges={hasChanges} saving={saving} loading={loading} loadError={loadError} isRealPatient={isRealPatient} recordId={recordId} onSave={salvarProntuario} />
          </Card>
        </div>
      )}

      {activeTab === "evolucao" && (
        <div className="pep-tab-content">
          <Card title="Evolução médica" description="Registre em texto livre a descrição do atendimento">
            <label className="pep-form-field" htmlFor="evolucao-livre">
              <span>Descrição do atendimento</span>
              <textarea
                id="evolucao-livre"
                className="form-input pep-evolution-textarea"
                rows={14}
                maxLength={10000}
                placeholder={EVOLUCAO_PLACEHOLDER}
                value={content.evolucao}
                onChange={(event) => atualizarCampoClinico("evolucao", event.target.value)}
              />
              <small className="pep-char-count">{content.evolucao.length.toLocaleString("pt-BR")} / 10.000 caracteres</small>
            </label>
            <RecordSaveBar hasChanges={hasChanges} saving={saving} loading={loading} loadError={loadError} isRealPatient={isRealPatient} recordId={recordId} onSave={salvarProntuario} />
          </Card>
        </div>
      )}

      {activeTab === "diagnosticos" && (
        <div className="pep-tab-content">
          <Card title="Diagnósticos" description="Registre diagnóstico principal, código CID-10 e situação">
            <div className="pep-demo-footnote">O catálogo abaixo é fictício e fica disponível apenas nos pacientes demonstrativos. Para pacientes reais, consulte o catálogo clínico institucional e informe o CID-10 manualmente.</div>
            <label className="pep-search-field">
              <span aria-hidden="true">⌕</span>
              <input value={diagnosisSearch} onChange={(event) => setDiagnosisSearch(event.target.value)} placeholder={isRealPatient ? "Catálogo demonstrativo indisponível para pacientes reais" : "Pesquisar diagnóstico ou CID-10 no catálogo demonstrativo"} aria-label="Pesquisar diagnóstico ou CID-10" disabled={isRealPatient} />
            </label>
            {diagnosisSearch && (
              <div className="pep-diagnosis-results">
                {catalogMatches.length ? catalogMatches.map((item) => (
                  <button
                    type="button"
                    key={item.code}
                    onClick={() => {
                      const updated = { ...structured.diagnostico, principal: item.name, cid10: item.code, status: "Ativo" };
                      atualizarCampoClinico("diagnostico", serializarCamposEstruturados("DIAGNOSTICO", DIAGNOSTICO_FIELDS, updated));
                      setDiagnosisSearch("");
                    }}
                  >
                    <strong>{item.code}</strong><span>{item.name}</span><small>Exemplo</small>
                  </button>
                )) : <p>Nenhum resultado neste catálogo demonstrativo.</p>}
              </div>
            )}
            <div className="pep-form-grid">
              {DIAGNOSTICO_FIELDS.map((field) => (
                field.key === "status" ? (
                  <label className="pep-form-field" htmlFor="diagnosis-status" key={field.key}>
                    <span>{field.label}</span>
                    <select id="diagnosis-status" className="form-input" value={structured.diagnostico.status} onChange={(event) => atualizarCampoEstruturado("diagnostico", "DIAGNOSTICO", DIAGNOSTICO_FIELDS, field.key, event.target.value)}>
                      <option value="">Selecione</option><option>Ativo</option><option>Resolvido</option><option>Inativo</option>
                    </select>
                  </label>
                ) : field.key === "data" ? (
                  <FormField key={field.key} id="diagnosis-date" label={field.label} type="date" value={structured.diagnostico.data} onChange={(value) => atualizarCampoEstruturado("diagnostico", "DIAGNOSTICO", DIAGNOSTICO_FIELDS, field.key, value)} />
                ) : field.key === "livre" || field.key === "secundarios" ? (
                  <FormTextArea key={field.key} id={`diagnosis-${field.key}`} label={field.label} value={structured.diagnostico[field.key]} onChange={(value) => atualizarCampoEstruturado("diagnostico", "DIAGNOSTICO", DIAGNOSTICO_FIELDS, field.key, value)} placeholder={field.placeholder} />
                ) : (
                  <FormField key={field.key} id={`diagnosis-${field.key}`} label={field.label} value={structured.diagnostico[field.key]} onChange={(value) => atualizarCampoEstruturado("diagnostico", "DIAGNOSTICO", DIAGNOSTICO_FIELDS, field.key, value)} placeholder={field.placeholder} />
                )
              ))}
            </div>
            <RecordSaveBar hasChanges={hasChanges} saving={saving} loading={loading} loadError={loadError} isRealPatient={isRealPatient} recordId={recordId} onSave={salvarProntuario} />
          </Card>
          <Card title="Diagnósticos na ficha" description="Resumo de dados cadastrados">
            {diagnosisItems.length ? <div className="pep-list">{diagnosisItems.map((item, index) => <div className="pep-list-row" key={`${item.code}-${index}`}><span className="pep-icon-badge">✚</span><div><strong>{item.name}</strong><small>{item.code ? `CID-10 ${item.code} · ` : ""}{item.status}</small></div></div>)}</div> : <div className="pep-empty-inline">Nenhum diagnóstico registrado.</div>}
          </Card>
        </div>
      )}

      {activeTab === "prescricoes" && (
        <div className="pep-tab-content">
          <div className="record-notice record-notice-warning"><strong>Área demonstrativa</strong><span>As prescrições adicionadas nesta tela não são transmitidas ao serviço nem substituem receita médica assinada. Use o fluxo oficial de prescrição da clínica.</span></div>
          <Card title="Nova prescrição" description="Preencha os dados do medicamento para visualizar o fluxo">
            <form className="pep-form-grid" onSubmit={adicionarPrescricao}>
              <FormField id="rx-name" label="Medicamento" value={prescriptionForm.medicamento} onChange={(value) => setPrescriptionForm((current) => ({ ...current, medicamento: value }))} placeholder="Nome do medicamento" required />
              <FormField id="rx-active" label="Princípio ativo" value={prescriptionForm.principio} onChange={(value) => setPrescriptionForm((current) => ({ ...current, principio: value }))} placeholder="Opcional" />
              <FormField id="rx-strength" label="Concentração" value={prescriptionForm.concentracao} onChange={(value) => setPrescriptionForm((current) => ({ ...current, concentracao: value }))} placeholder="Ex.: concentração" />
              <FormField id="rx-dose" label="Dosagem" value={prescriptionForm.dose} onChange={(value) => setPrescriptionForm((current) => ({ ...current, dose: value }))} placeholder="Dose por administração" required />
              <label className="pep-form-field" htmlFor="rx-route"><span>Via de administração</span><select id="rx-route" className="form-input" value={prescriptionForm.via} onChange={(event) => setPrescriptionForm((current) => ({ ...current, via: event.target.value }))}><option>Oral</option><option>Tópica</option><option>Inalatória</option><option>Outra</option></select></label>
              <FormField id="rx-frequency" label="Frequência" value={prescriptionForm.frequencia} onChange={(value) => setPrescriptionForm((current) => ({ ...current, frequencia: value }))} placeholder="Conforme avaliação" />
              <FormField id="rx-duration" label="Duração" value={prescriptionForm.duracao} onChange={(value) => setPrescriptionForm((current) => ({ ...current, duracao: value }))} placeholder="Período" />
              <FormField id="rx-quantity" label="Quantidade" value={prescriptionForm.quantidade} onChange={(value) => setPrescriptionForm((current) => ({ ...current, quantidade: value }))} placeholder="Unidades" />
              <FormTextArea id="rx-instructions" label="Orientações de uso" value={prescriptionForm.orientacoes} onChange={(value) => setPrescriptionForm((current) => ({ ...current, orientacoes: value }))} placeholder="Orientações adicionais" />
              <div className="pep-form-actions pep-form-field-wide"><span>Prescritor: {professionalName}</span><Btn type="submit">＋ Adicionar à demonstração</Btn></div>
            </form>
          </Card>
          <Card title="Medicamentos" description="Situação demonstrativa nesta sessão">
            {prescriptions.length ? <div className="pep-medication-list">{prescriptions.map((item, index) => <div className="pep-medication-row" key={item.id || `${item.name}-${index}`}><span className="pep-icon-badge">℞</span><div className="pep-medication-copy"><strong>{item.name}</strong><small>{item.principio || item.concentracao || ""} {item.dosage || item.concentracao || ""} · {item.via || ""} · {item.frequencia || ""}</small><small>{item.date ? `Registrado ${item.date} · ` : ""}{item.status || "Em uso"}</small></div><div className="pep-row-actions"><span className={`pep-state-pill ${item.status === "Suspenso" ? "is-muted" : ""}`}>{item.status || "Em uso"}</span>{item.status !== "Suspenso" && <button type="button" className="pep-text-button" onClick={() => alterarStatusPrescricao(index)}>Suspender</button>}</div></div>)}</div> : <div className="pep-empty-state"><span>℞</span><strong>Nenhuma prescrição cadastrada</strong><p>Adicione um item para testar o fluxo demonstrativo.</p></div>}
          </Card>
        </div>
      )}

      {activeTab === "exercicios" && (
        <div className="pep-tab-content">
          {!isRealPatient && (
            <div className="record-notice record-notice-warning">
              <strong>Paciente demonstrativo</strong>
              <span>Prescrições de exercícios exigem um paciente cadastrado.</span>
            </div>
          )}
          {exerciseError && (
            <div className="record-notice record-notice-error" role="alert">
              <strong>Não foi possível carregar os exercícios</strong>
              <span>{exerciseError}</span>
            </div>
          )}
          <Card title="Prescrever exercício terapêutico" description="Selecione um exercício do catálogo e defina a frequência">
            {isRealPatient ? (
              <form className="pep-form-grid" onSubmit={prescreverExercicio}>
                <label className="pep-form-field" htmlFor="exercise-select">
                  <span>Exercício do catálogo</span>
                  <select
                    id="exercise-select"
                    className="form-input"
                    value={exercisePrescriptionForm.exercicio_id}
                    onChange={(event) => setExercisePrescriptionForm((current) => ({ ...current, exercicio_id: event.target.value }))}
                    required
                  >
                    <option value="">Selecione um exercício</option>
                    {exerciseCatalog.map((exercise) => (
                      <option key={exercise.id} value={exercise.id}>{exercise.nome}</option>
                    ))}
                  </select>
                </label>
                <FormField
                  id="exercise-frequency"
                  label="Frequência"
                  value={exercisePrescriptionForm.frequencia}
                  onChange={(value) => setExercisePrescriptionForm((current) => ({ ...current, frequencia: value }))}
                  placeholder="Ex.: 3 vezes por semana"
                  maxLength={100}
                  required
                />
                <div className="pep-form-actions pep-form-field-wide">
                  <span>As prescrições ficam vinculadas ao profissional autenticado.</span>
                  <Btn type="submit" disabled={exerciseSaving || exerciseLoading || exerciseCatalog.length === 0}>
                    {exerciseSaving ? "Prescrevendo..." : "Prescrever exercício"}
                  </Btn>
                </div>
              </form>
            ) : (
              <div className="pep-empty-inline">Nenhuma ação clínica disponível para paciente de demonstração.</div>
            )}
            {isRealPatient && !exerciseLoading && exerciseCatalog.length === 0 && (
              <div className="pep-inline-empty-note">O catálogo está vazio. Cadastre um exercício para disponibilizá-lo à prescrição.</div>
            )}
          </Card>

          {isRealPatient && (
            <Card title="Adicionar exercício ao catálogo" description="O exercício ficará disponível para prescrição clínica">
              <form className="pep-form-grid" onSubmit={criarExercicio}>
                <FormField
                  id="exercise-name"
                  label="Nome do exercício"
                  value={exerciseForm.nome}
                  onChange={(value) => setExerciseForm((current) => ({ ...current, nome: value }))}
                  placeholder="Nome curto e identificável"
                  maxLength={100}
                  required
                />
                <FormField
                  id="exercise-video"
                  label="Link de vídeo (opcional)"
                  type="url"
                  value={exerciseForm.link_video}
                  onChange={(value) => setExerciseForm((current) => ({ ...current, link_video: value }))}
                  placeholder="https://..."
                  maxLength={255}
                />
                <FormTextArea
                  id="exercise-description"
                  label="Descrição e instruções"
                  value={exerciseForm.descricao}
                  onChange={(value) => setExerciseForm((current) => ({ ...current, descricao: value }))}
                  placeholder="Orientações para a execução correta"
                  rows={3}
                  maxLength={5000}
                />
                <div className="pep-form-actions pep-form-field-wide">
                  <Btn type="submit" disabled={exerciseSaving}>
                    {exerciseSaving ? "Salvando..." : "Adicionar ao catálogo"}
                  </Btn>
                </div>
              </form>
            </Card>
          )}

          <Card title="Exercícios prescritos" description="Acompanhe frequência, situação e registros de realização">
            {exerciseLoading ? (
              <div className="record-loading" role="status">Carregando prescrições...</div>
            ) : exercisePrescriptions.length ? (
              <div className="pep-exercise-list">
                {exercisePrescriptions.map((prescription) => {
                  const canManage =
                    String(prescription.profissional_id) === String(professional?.id);
                  const logs = exerciseLogs[prescription.id] || [];
                  return (
                    <article className="pep-exercise-card" key={prescription.id}>
                      <div className="pep-exercise-heading">
                        <span className="pep-icon-badge">↻</span>
                        <div>
                          <h3>{prescription.exercicio.nome}</h3>
                          <p>{prescription.frequencia} · Prescrito em {formatarDataHora(prescription.criado_em)}</p>
                        </div>
                        <span className={`pep-state-pill ${prescription.ativa ? "" : "is-muted"}`}>
                          {prescription.ativa ? "Ativo" : "Inativo"}
                        </span>
                      </div>
                      <p className="pep-exercise-description">{prescription.exercicio.descricao}</p>
                      {prescription.exercicio.link_video && (
                        <a className="pep-exercise-video" href={prescription.exercicio.link_video} target="_blank" rel="noreferrer">
                          ▶ Assistir demonstração
                        </a>
                      )}
                      <div className="pep-exercise-footer">
                        <span>{logs.length} registro(s) de realização</span>
                        {canManage && (
                          <button type="button" className="pep-text-button" onClick={() => alterarStatusExercicio(prescription)}>
                            {prescription.ativa ? "Suspender prescrição" : "Reativar prescrição"}
                          </button>
                        )}
                      </div>
                      {logs.length > 0 && (
                        <details className="pep-exercise-logs">
                          <summary>Ver registros de realização</summary>
                          <ul>
                            {logs.map((log) => (
                              <li key={log.id}>
                                <span>{formatarDataHora(log.realizado_em)}</span>
                                {log.nivel_dor !== null && <span>Dor relatada: {log.nivel_dor}/10</span>}
                                {log.observacoes && <span>{log.observacoes}</span>}
                              </li>
                            ))}
                          </ul>
                        </details>
                      )}
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="pep-empty-state">
                <span>↻</span>
                <strong>Nenhum exercício prescrito</strong>
                <p>As prescrições terapêuticas deste paciente aparecerão aqui.</p>
              </div>
            )}
          </Card>

          {isRealPatient && exerciseCatalog.length > 0 && (
            <Card title="Catálogo de exercícios" description={`${exerciseCatalog.length} exercício(s) disponíveis`}>
              <div className="pep-list">
                {exerciseCatalog.map((exercise) => (
                  <div className="pep-list-row" key={exercise.id}>
                    <span className="pep-icon-badge">↻</span>
                    <div><strong>{exercise.nome}</strong><small>{exercise.descricao}</small></div>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      )}

      {activeTab === "exames" && (
        <div className="pep-tab-content">
          <div className="record-notice record-notice-info"><strong>Solicitações de exame demonstrativas</strong><span>O serviço atual armazena arquivos de exames; solicitações e status preenchidos neste formulário permanecem apenas nesta tela.</span></div>
          <Card title="Solicitar exame" description="Inclua um exame para acompanhar o estado do fluxo">
            <form className="pep-form-grid" onSubmit={adicionarExame}>
              <FormField id="exam-name" label="Nome do exame" value={examForm.nome} onChange={(value) => setExamForm((current) => ({ ...current, nome: value }))} placeholder="Nome do exame" required />
              <label className="pep-form-field" htmlFor="exam-category"><span>Categoria</span><select id="exam-category" className="form-input" value={examForm.categoria} onChange={(event) => setExamForm((current) => ({ ...current, categoria: event.target.value }))}><option>Laboratorial</option><option>Imagem</option><option>Clínico</option><option>Outro</option></select></label>
              <FormField id="exam-doctor" label="Profissional solicitante" value={examForm.solicitante || professionalName} onChange={(value) => setExamForm((current) => ({ ...current, solicitante: value }))} placeholder={professionalName} />
              <FormTextArea id="exam-note" label="Observações" value={examForm.observacao} onChange={(value) => setExamForm((current) => ({ ...current, observacao: value }))} placeholder="Informações relevantes" />
              <div className="pep-form-actions pep-form-field-wide"><span>Data: {new Date().toLocaleDateString("pt-BR")}</span><Btn type="submit">＋ Adicionar exame</Btn></div>
            </form>
          </Card>
          <Card title="Exames e resultados" description="Anexos reais disponíveis ficam organizados na aba Documentos">
            {exams.length ? <div className="pep-table-wrap"><table className="pep-table"><thead><tr><th>Exame</th><th>Data</th><th>Categoria</th><th>Status</th></tr></thead><tbody>{exams.map((exam, index) => <tr key={exam.id || `${exam.name}-${index}`}><td><strong>{exam.name}</strong></td><td>{exam.date || "Não informada"}</td><td>{exam.categoria || "Exame"}</td><td><select className="pep-status-select" aria-label={`Status de ${exam.name}`} value={exam.status || "Solicitado"} onChange={(event) => setExams((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, status: event.target.value } : item))}><option>Solicitado</option><option>Agendado</option><option>Realizado</option><option>Resultado disponível</option></select></td></tr>)}</tbody></table></div> : <div className="pep-empty-state"><span>⌕</span><strong>Nenhum exame registrado</strong><p>Solicitações adicionadas na demonstração aparecem aqui.</p></div>}
          </Card>
        </div>
      )}

      {activeTab === "documentos" && (
        <div className="pep-tab-content">
          <Card title="Documentos e anexos" description="Arquivos PDF e imagens vinculados ao paciente">
            {isRealPatient ? (
              <form className="pep-document-form" onSubmit={anexarDocumento}>
                <div className="pep-form-grid">
                  <label className="pep-form-field" htmlFor="document-type"><span>Categoria</span><select id="document-type" className="form-input" value={documentForm.tipo} onChange={(event) => setDocumentForm((current) => ({ ...current, tipo: event.target.value }))}><option value="exame">Exame</option><option value="laudo">Laudo médico</option><option value="receita">Receita</option><option value="anexo">Outro anexo</option></select></label>
                  <FormField id="document-title" label="Título" value={documentForm.titulo} onChange={(value) => setDocumentForm((current) => ({ ...current, titulo: value }))} placeholder="Título do documento" />
                  <FormTextArea id="document-description" label="Descrição" value={documentForm.descricao} onChange={(value) => setDocumentForm((current) => ({ ...current, descricao: value }))} placeholder="Descrição opcional" rows={2} />
                  <label className="pep-form-field pep-file-picker" htmlFor="document-file"><span>Selecionar arquivo · PDF, PNG ou JPEG · até 10 MB</span><input id="document-file" name="arquivo" type="file" accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg" required /></label>
                  <div className="pep-form-actions pep-form-field-wide"><Btn type="submit" disabled={uploading}>{uploading ? "Enviando..." : "Anexar documento"}</Btn></div>
                </div>
              </form>
            ) : <div className="record-notice record-notice-warning"><strong>Cadastro demonstrativo</strong><span>O envio real de arquivos exige a identificação de um paciente cadastrado.</span></div>}
            {documentsError && <div className="record-notice record-notice-error" role="alert">{documentsError}</div>}
            {documents.length ? <div className="pep-document-list">{documents.map((document) => <div className="pep-document-row" key={document.id}><span className="file-icon">▧</span><div><strong>{document.titulo}</strong><small>{document.tipo} · {formatarDataHora(document.criado_em)} · {document.nome_arquivo}</small><small>{document.descricao || document.status || "Documento clínico"}</small></div><button type="button" className="pep-text-button" onClick={() => abrirDocumento(document)}>Abrir</button></div>)}</div> : !documentsError && <div className="pep-empty-state"><span>▧</span><strong>Nenhum documento anexado</strong><p>Adicione PDFs ou imagens para relacioná-los ao paciente.</p></div>}
          </Card>
        </div>
      )}

      </div>

      {hasChanges && (
        <div className="pep-sticky-save">
          <span>Você tem alterações clínicas não salvas.</span>
          <Btn onClick={salvarProntuario} disabled={saving || loading || Boolean(loadError) || !isRealPatient}>
            {saving ? "Salvando..." : recordId ? "Registrar nova versão" : "Salvar prontuário"}
          </Btn>
        </div>
      )}
    </div>
  );
}

function RecordSaveBar({ hasChanges, saving, loading, loadError, isRealPatient, recordId, onSave }) {
  return (
    <footer className="record-submit-bar">
      <div>
        <strong>{hasChanges ? "Rascunho em andamento" : "Registro atualizado"}</strong>
        <span>
          {isRealPatient
            ? "O registro será associado ao profissional autenticado."
            : "Cadastros demonstrativos não permitem gravação no servidor."}
        </span>
      </div>
      <Btn onClick={onSave} disabled={saving || loading || Boolean(loadError) || !isRealPatient || !hasChanges}>
        {saving ? "Salvando..." : recordId ? "Registrar nova versão" : "Salvar prontuário"}
      </Btn>
    </footer>
  );
}
