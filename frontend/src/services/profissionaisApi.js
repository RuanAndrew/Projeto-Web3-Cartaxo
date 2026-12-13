import { API_URL as GATEWAY_URL } from "../config/env.js";
import { garantirSessaoValida, obterToken, removerToken } from "../utils/auth.js";

const API_URL = (
  import.meta.env.VITE_PROFISSIONAIS_API_URL || GATEWAY_URL
).replace(/\/$/, "");

async function request(path, options = {}) {
  const { body, headers, ...rest } = options;

  let token = obterToken() || (await garantirSessaoValida());
  const montarOpcoes = (tk) => ({
    ...rest,
    headers: {
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(tk ? { Authorization: `Bearer ${tk}` } : {}),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  let response;
  try {
    response = await fetch(`${API_URL}${path}`, montarOpcoes(token));
    if (response.status === 401) {
      removerToken();
      token = await garantirSessaoValida();
      if (token) {
        response = await fetch(`${API_URL}${path}`, montarOpcoes(token));
      }
    }
  } catch {
    throw new Error(
      `Não foi possível conectar ao ms-profissionais em ${API_URL}. Verifique se o container está rodando.`
    );
  }

  if (response.status === 204) {
    return null;
  }

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const detail = data?.detail;
    if (typeof detail === "string") {
      throw new Error(detail);
    }
    if (Array.isArray(detail) && detail.length > 0) {
      throw new Error(
        detail.map((item) => item.msg || JSON.stringify(item)).join("; ")
      );
    }
    throw new Error(`Erro ${response.status} ao comunicar com o servidor.`);
  }

  return data;
}

export const DIAS_SEMANA = [
  { value: "SEGUNDA", label: "Segunda-feira", short: "Seg", jsDay: 1 },
  { value: "TERCA", label: "Terça-feira", short: "Ter", jsDay: 2 },
  { value: "QUARTA", label: "Quarta-feira", short: "Qua", jsDay: 3 },
  { value: "QUINTA", label: "Quinta-feira", short: "Qui", jsDay: 4 },
  { value: "SEXTA", label: "Sexta-feira", short: "Sex", jsDay: 5 },
  { value: "SABADO", label: "Sábado", short: "Sáb", jsDay: 6 },
  { value: "DOMINGO", label: "Domingo", short: "Dom", jsDay: 0 },
];

export function formatHora(valor = "") {
  return valor.slice(0, 5);
}

export function hojeIso() {
  const hoje = new Date();
  const ano = hoje.getFullYear();
  const mes = String(hoje.getMonth() + 1).padStart(2, "0");
  const dia = String(hoje.getDate()).padStart(2, "0");
  return `${ano}-${mes}-${dia}`;
}

export function somarDiasIso(dataIso, dias) {
  const base = dataIso ? new Date(`${dataIso}T12:00:00`) : new Date();
  base.setDate(base.getDate() + dias);
  const ano = base.getFullYear();
  const mes = String(base.getMonth() + 1).padStart(2, "0");
  const dia = String(base.getDate()).padStart(2, "0");
  return `${ano}-${mes}-${dia}`;
}

export function diaSemanaDeData(dataIso = "") {
  if (!dataIso) return "SEGUNDA";
  const d = new Date(`${dataIso}T12:00:00`);
  if (Number.isNaN(d.getTime())) return "SEGUNDA";
  const jsDay = d.getDay();
  return (
    DIAS_SEMANA.find((item) => item.jsDay === jsDay)?.value || "SEGUNDA"
  );
}

export function proximaDataParaDiaSemana(diaValor, referenciaIso = "") {
  const base = referenciaIso
    ? new Date(`${referenciaIso}T12:00:00`)
    : new Date();
  const alvo = DIAS_SEMANA.find((d) => d.value === diaValor);
  if (!alvo || Number.isNaN(base.getTime())) return hojeIso();
  const diff = (alvo.jsDay - base.getDay() + 7) % 7;
  base.setDate(base.getDate() + diff);
  const ano = base.getFullYear();
  const mes = String(base.getMonth() + 1).padStart(2, "0");
  const dia = String(base.getDate()).padStart(2, "0");
  return `${ano}-${mes}-${dia}`;
}

export function formatDataBR(dataIso = "") {
  if (!dataIso) return "";
  const partes = String(dataIso).slice(0, 10).split("-");
  if (partes.length !== 3) return dataIso;
  return `${partes[2]}/${partes[1]}/${partes[0]}`;
}

export function formatDataExtenso(dataIso = "") {
  if (!dataIso) return "";
  const d = new Date(`${dataIso}T12:00:00`);
  if (Number.isNaN(d.getTime())) return dataIso;
  return d.toLocaleDateString("pt-BR", {
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

// Especialidades (UC06)
export const listarEspecialidades = () => request("/especialidades");
export const criarEspecialidade = (nome) =>
  request("/especialidades", { method: "POST", body: { nome } });
export const atualizarEspecialidade = (id, nome) =>
  request(`/especialidades/${id}`, { method: "PUT", body: { nome } });
export const removerEspecialidade = (id) =>
  request(`/especialidades/${id}`, { method: "DELETE" });

// Profissionais (UC05) e vínculo N:N com especialidades
export const listarProfissionais = (filtros = {}) => {
  const params = new URLSearchParams();
  Object.entries(filtros).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") {
      params.set(k, String(v));
    }
  });
  const qs = params.toString();
  return request(`/profissionais${qs ? `?${qs}` : ""}`);
};
export const criarProfissional = (dados) =>
  request("/profissionais", { method: "POST", body: dados });
export const atualizarProfissional = (id, dados) =>
  request(`/profissionais/${id}`, { method: "PUT", body: dados });
export const atualizarContatoProfissional = (id, dados) => request(`/profissionais/${id}`, { method: "PATCH", body: dados });
export const alterarStatusProfissional = (id, ativo) =>
  request(`/profissionais/${id}`, { method: "PATCH", body: { ativo } });
export const removerProfissional = (id) =>
  request(`/profissionais/${id}`, { method: "DELETE" });

export const associarEspecialidades = (profissionalId, especialidadeIds) =>
  request(`/profissionais/${profissionalId}/especialidades`, {
    method: "POST",
    body: { especialidade_ids: especialidadeIds },
  });
export const substituirEspecialidades = (profissionalId, especialidadeIds) =>
  request(`/profissionais/${profissionalId}/especialidades`, {
    method: "PUT",
    body: { especialidade_ids: especialidadeIds },
  });
export const desassociarEspecialidades = (profissionalId, especialidadeIds) => {
  const params = new URLSearchParams();
  especialidadeIds.forEach((id) => params.append("especialidade_ids", String(id)));
  return request(
    `/profissionais/${profissionalId}/especialidades?${params.toString()}`,
    { method: "DELETE" }
  );
};

export async function definirEspecialidadesProfissional(profissional, novosIds) {
  const limpos = Array.from(
    new Set(
      (Array.isArray(novosIds) ? novosIds : [])
        .map((id) => Number(id))
        .filter((id) => Number.isInteger(id) && id > 0)
    )
  );
  if (limpos.length > 0) {
    return substituirEspecialidades(profissional.id, limpos);
  }
  const atuais = Array.isArray(profissional?.especialidades)
    ? profissional.especialidades.map((e) => Number(e.id)).filter(Boolean)
    : [];
  if (atuais.length > 0) {
    return desassociarEspecialidades(profissional.id, atuais);
  }
  return profissional;
}

export async function sincronizarUsuariosProfissionais(
  usuariosAuth,
  listaProfissionaisExistentes = null
) {
  const medicos = (Array.isArray(usuariosAuth) ? usuariosAuth : []).filter(
    (u) => u && u.perfil === "PROFISSIONAL"
  );
  const profs = Array.isArray(listaProfissionaisExistentes)
    ? listaProfissionaisExistentes
    : await listarProfissionais();

  if (medicos.length === 0) {
    return profs;
  }

  let houveAlteracao = false;

  for (const u of medicos) {
    const uid = String(u.id || "").trim();
    const uemail = String(u.email || "").trim().toLowerCase();
    const unome = String(u.nome || "").trim().toLowerCase();

    const existente = profs.find((p) => {
      if (uid && String(p.usuario_id || "").trim() === uid) return true;
      if (uemail && String(p.email_contato || "").trim().toLowerCase() === uemail) {
        return true;
      }
      if (unome && String(p.nome || "").trim().toLowerCase() === unome) {
        return true;
      }
      return false;
    });

    if (existente) {
      const patch = {};
      if (uid && existente.usuario_id !== uid) {
        patch.usuario_id = uid;
      }
      if (u.email && !existente.email_contato) {
        patch.email_contato = u.email;
      }
      if (Object.keys(patch).length > 0) {
        try {
          await atualizarContatoProfissional(existente.id, patch);
          houveAlteracao = true;
        } catch {
          /* mantém registro atual se falhar */
        }
      }
    } else {
      const cpfDigitos = String(u.cpf || "").replace(/\D/g, "");
      const sufixoUid = uid.replace(/[^a-zA-Z0-9]/g, "").slice(0, 6).toUpperCase();
      const docBase =
        cpfDigitos.length >= 6
          ? `CRM-${cpfDigitos.slice(0, 6)}`
          : `CRM-${sufixoUid || Math.floor(100000 + Math.random() * 900000)}`;
      try {
        await criarProfissional({
          nome: u.nome,
          documento_registro: docBase,
          email_contato: u.email || null,
          usuario_id: uid || null,
          ativo: u.status === "ATIVO",
          especialidade_ids: [],
        });
        houveAlteracao = true;
      } catch {
        try {
          await criarProfissional({
            nome: u.nome,
            documento_registro: `${docBase}-${sufixoUid.slice(0, 3) || "ALT"}`,
            email_contato: u.email || null,
            usuario_id: uid || null,
            ativo: u.status === "ATIVO",
            especialidade_ids: [],
          });
          houveAlteracao = true;
        } catch {
          /* ignora se já criado concorrentemente */
        }
      }
    }
  }

  return houveAlteracao ? listarProfissionais() : profs;
}

// Disponibilidades / Agenda (UC07 e UC08)
export const listarDisponibilidades = (profissionalId) =>
  request(`/profissionais/${profissionalId}/disponibilidades`);
export const adicionarDisponibilidade = (profissionalId, dados) =>
  request(`/profissionais/${profissionalId}/disponibilidades`, {
    method: "POST",
    body: dados,
  });
export const substituirDisponibilidades = (profissionalId, lista) =>
  request(`/profissionais/${profissionalId}/disponibilidades`, {
    method: "PUT",
    body: lista,
  });
export const atualizarDisponibilidade = (id, dados) =>
  request(`/disponibilidades/${id}`, { method: "PUT", body: dados });
export const removerDisponibilidade = (id) =>
  request(`/disponibilidades/${id}`, { method: "DELETE" });
export const buscarHorariosDisponiveis = (filtros = {}) => {
  const params = new URLSearchParams();
  Object.entries(filtros).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") {
      params.set(k, String(v));
    }
  });
  const qs = params.toString();
  return request(`/disponibilidades/busca${qs ? `?${qs}` : ""}`);
};

