import { apiGet, apiPatch, apiPost } from "../utils/api.js";

export function listarCatalogo(opcoes) {
  return apiGet("/exercicios/catalogo", opcoes);
}

export function criarExercicio(dados) {
  return apiPost("/exercicios/catalogo", dados);
}

export function listarPrescricoes(pacienteId, opcoes) {
  const consulta = pacienteId
    ? `?paciente_id=${encodeURIComponent(pacienteId)}`
    : "";
  return apiGet(`/exercicios/prescricoes${consulta}`, opcoes);
}

export function prescreverExercicio(dados) {
  return apiPost("/exercicios/prescricoes", dados);
}

export function atualizarPrescricao(prescricaoId, dados) {
  return apiPatch(`/exercicios/prescricoes/${prescricaoId}`, dados);
}

export function listarRealizacoes(prescricaoId, opcoes) {
  return apiGet(`/exercicios/prescricoes/${prescricaoId}/registros`, opcoes);
}

export function registrarRealizacao(prescricaoId) {
  return apiPost(`/exercicios/prescricoes/${prescricaoId}/registros`, {});
}
