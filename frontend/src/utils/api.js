import { API_URL } from "../config/env.js";
import { garantirSessaoValida, obterToken, removerToken } from "./auth.js";

export class ApiError extends Error {
  constructor(status, mensagem) {
    super(mensagem);
    this.name = "ApiError";
    this.status = status;
  }
}

export function mensagemPorStatus(status, detalhe) {
  if (status === 401) return "Sua sessão expirou ou é inválida. Entre novamente.";
  if (status === 403) return "Você não tem permissão para acessar este recurso.";
  if (status === 404) return "Recurso não encontrado.";
  if (status === 502 || status === 504) return "O serviço está indisponível no momento. Tente novamente em instantes.";
  return typeof detalhe === "string" && detalhe ? detalhe : "Ocorreu um erro inesperado.";
}

/** Requisição autenticada no API Gateway. Devolve o JSON ou lança ApiError. */
export async function apiRequest(metodo, caminho, { signal, body } = {}) {
  let token = obterToken() || (await garantirSessaoValida());
  if (!token) throw new ApiError(401, mensagemPorStatus(401));

  let resposta;
  const enviar = () =>
    fetch(`${API_URL}${caminho}`, {
      method: metodo,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    });

  try {
    resposta = await enviar();
    if (resposta.status === 401) {
      removerToken();
      token = await garantirSessaoValida();
      if (token) {
        resposta = await enviar();
      }
    }
  } catch (erro) {
    if (erro.name === "AbortError") throw erro;
    throw new ApiError(0, "Não foi possível conectar ao servidor.");
  }

  if (!resposta.ok) {
    let detalhe = "";
    try {
      detalhe = (await resposta.json()).detail;
    } catch {
      /* resposta sem corpo JSON */
    }
    if (Array.isArray(detalhe)) {
      detalhe = detalhe.map((item) => item.msg || JSON.stringify(item)).join("; ");
    }
    throw new ApiError(resposta.status, mensagemPorStatus(resposta.status, detalhe));
  }

  if (resposta.status === 204) return null;
  return resposta.json();
}

/** GET autenticado no API Gateway. */
export function apiGet(caminho, opcoes) {
  return apiRequest("GET", caminho, opcoes);
}

/** POST autenticado no API Gateway. */
export function apiPost(caminho, body, opcoes) {
  return apiRequest("POST", caminho, { ...opcoes, body });
}

/** PATCH autenticado no API Gateway. */
export function apiPatch(caminho, body, opcoes) {
  return apiRequest("PATCH", caminho, { ...opcoes, body });
}

/** DELETE autenticado no API Gateway. */
export function apiDelete(caminho, opcoes) {
  return apiRequest("DELETE", caminho, opcoes);
}
