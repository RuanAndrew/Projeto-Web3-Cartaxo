import { API_URL } from "../config/env.js";
import { ApiError, mensagemPorStatus } from "../utils/api.js";
import {
  garantirSessaoValida,
  obterRefreshToken,
  obterToken,
  removerSessao,
  removerToken,
  salvarPerfil,
  salvarRefreshToken,
  salvarToken,
  salvarUsuario,
} from "../utils/auth.js";

async function requestJson(caminho, { method = "GET", corpo, token } = {}) {
  let resposta;
  try {
    const cabecalhos = {};
    if (corpo !== undefined) {
      cabecalhos["Content-Type"] = "application/json";
    }
    if (token) {
      cabecalhos.Authorization = `Bearer ${token}`;
    }
    resposta = await fetch(`${API_URL}${caminho}`, {
      method,
      headers: cabecalhos,
      body: corpo !== undefined ? JSON.stringify(corpo) : undefined,
    });
  } catch {
    throw new ApiError(0, "NÃ£o foi possÃ­vel conectar ao servidor.");
  }

  if (!resposta.ok) {
    let detalhe = "";
    try {
      const errJson = await resposta.json();
      if (typeof errJson?.detail === "string") {
        detalhe = errJson.detail;
      } else if (Array.isArray(errJson?.detail) && errJson.detail.length > 0) {
        detalhe = errJson.detail
          .map((item) => item.msg || JSON.stringify(item))
          .join("; ");
      }
    } catch {}
    throw new ApiError(
      resposta.status,
      mensagemPorStatus(resposta.status, detalhe)
    );
  }
  return resposta.json();
}

async function requestAutenticado(caminho, opcoes = {}) {
  let token = obterToken() || (await garantirSessaoValida());
  try {
    return await requestJson(caminho, { ...opcoes, token });
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      removerToken();
      token = await garantirSessaoValida();
      if (token) {
        return await requestJson(caminho, { ...opcoes, token });
      }
    }
    throw err;
  }
}

export async function entrar(email, senha) {
  const sessao = await requestJson("/auth/login", {
    method: "POST",
    corpo: {
      email: email.trim(),
      senha,
    },
  });
  salvarToken(sessao.access_token);
  salvarRefreshToken(sessao.refresh_token);
  salvarPerfil(sessao.usuario?.perfil ?? null);
  salvarUsuario(sessao.usuario ?? null);
  return sessao;
}

export async function ativarPrimeiroAcesso({
  cpf,
  data_nascimento,
  email,
  senha,
}) {
  const sessao = await requestJson("/auth/primeiro-acesso", {
    method: "POST",
    corpo: {
      cpf: cpf.replace(/\D/g, ""),
      data_nascimento,
      email: email.trim().toLowerCase(),
      senha,
    },
  });
  salvarToken(sessao.access_token);
  salvarRefreshToken(sessao.refresh_token);
  salvarPerfil(sessao.usuario?.perfil ?? null);
  salvarUsuario(sessao.usuario ?? null);
  return sessao;
}


export async function autocadastrarPaciente({
  nome_completo,
  cpf,
  data_nascimento,
  telefone_principal,
  sexo = "NAO_INFORMAR",
  email,
  senha,
}) {
  const sessao = await requestJson("/auth/autocadastro-paciente", {
    method: "POST",
    corpo: {
      nome_completo: nome_completo.trim(),
      cpf: cpf.replace(/\D/g, ""),
      data_nascimento,
      telefone_principal: telefone_principal.trim(),
      sexo,
      email: email.trim().toLowerCase(),
      senha,
    },
  });
  salvarToken(sessao.access_token);
  salvarRefreshToken(sessao.refresh_token);
  salvarPerfil(sessao.usuario?.perfil ?? null);
  salvarUsuario(sessao.usuario ?? null);
  return sessao;
}

export async function sair() {
  const token = obterToken();
  const refresh = obterRefreshToken();
  try {
    if (token) {
      await requestJson("/auth/logout", {
        method: "POST",
        corpo: { refresh_token: refresh },
        token,
      });
    }
  } catch {
    /* garante encerramento local mesmo se o servidor não responder */
  } finally {
    removerSessao();
  }
}

export async function listarUsuarios(filtros = {}) {
  const params = new URLSearchParams();
  Object.entries(filtros).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "" && v !== "TODOS") {
      params.set(k, String(v));
    }
  });
  const qs = params.toString();
  return requestAutenticado(`/auth/usuarios${qs ? `?${qs}` : ""}`);
}

export async function cadastrarUsuario(dados) {
  return requestAutenticado("/auth/register", {
    method: "POST",
    corpo: dados,
  });
}

export async function alterarStatusUsuario(usuarioId, status) {
  return requestAutenticado(`/auth/usuarios/${usuarioId}/status`, {
    method: "PATCH",
    corpo: { status },
  });
}

export async function redefinirSenhaUsuario(usuarioId, senha) {
  return requestAutenticado(`/auth/usuarios/${usuarioId}/senha`, {
    method: "PATCH",
    corpo: { senha },
  });
}

export async function excluirUsuario(usuarioId) {
  return requestAutenticado(`/auth/usuarios/${usuarioId}`, {
    method: "DELETE",
  });
}

export async function atualizarMeusDadosAcesso({
  email,
  senhaAtual,
  novaSenha,
}) {
  const corpo = {
    senha_atual: senhaAtual,
  };
  if (email && email.trim()) {
    corpo.email = email.trim().toLowerCase();
  }
  if (novaSenha && novaSenha.trim()) {
    corpo.nova_senha = novaSenha;
  }

  const sessao = await requestAutenticado("/auth/me", {
    method: "PATCH",
    corpo,
  });

  if (sessao?.access_token) salvarToken(sessao.access_token);
  if (sessao?.refresh_token) salvarRefreshToken(sessao.refresh_token);
  if (sessao?.usuario?.perfil) salvarPerfil(sessao.usuario.perfil);
  if (sessao?.usuario) salvarUsuario(sessao.usuario);

  return sessao;
}
