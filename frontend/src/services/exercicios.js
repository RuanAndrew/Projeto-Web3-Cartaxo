import { apiDelete, apiGet, apiPatch, apiPost } from "../utils/api.js";

export function listarCatalogo(opcoes) {
  return apiGet("/exercicios/catalogo", opcoes);
}

export function criarExercicio(dados) {
  return apiPost("/exercicios/catalogo", dados);
}

export function listarPrescricoes(pacienteId, opcoes = {}) {
  const { apenasAtivas, ...fetchOpcoes } = opcoes || {};
  const params = new URLSearchParams();
  if (pacienteId) {
    params.set("paciente_id", pacienteId);
  }
  if (typeof apenasAtivas === "boolean") {
    params.set("apenas_ativas", String(apenasAtivas));
  }
  const qs = params.toString();
  return apiGet(`/exercicios/prescricoes${qs ? `?${qs}` : ""}`, fetchOpcoes);
}

export function prescreverExercicio(dados) {
  return apiPost("/exercicios/prescricoes", dados);
}

export function atualizarPrescricao(prescricaoId, dados) {
  return apiPatch(`/exercicios/prescricoes/${prescricaoId}`, dados);
}

export function removerPrescricao(prescricaoId) {
  return apiDelete(`/exercicios/prescricoes/${prescricaoId}`);
}

export function listarRealizacoes(prescricaoId, opcoes) {
  return apiGet(`/exercicios/prescricoes/${prescricaoId}/registros`, opcoes);
}

export function registrarRealizacao(prescricaoId, dados = {}) {
  return apiPost(`/exercicios/prescricoes/${prescricaoId}/registros`, dados);
}

export function removerRealizacao(prescricaoId, registroId) {
  return apiDelete(
    `/exercicios/prescricoes/${prescricaoId}/registros/${registroId}`
  );
}
