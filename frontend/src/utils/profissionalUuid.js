export const PROFISSIONAL_UUID_PADRAO = "119d0caf-2b76-4782-85a5-65937af47356";

export const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const UUID_POR_NOME_PROFISSIONAL = {
  "ana": "119d0caf-2b76-4782-85a5-65937af47356",
  "dr. rafael almeida": "8ea76527-e510-48c8-bbe7-38515fed29f1",
  "rafael almeida": "8ea76527-e510-48c8-bbe7-38515fed29f1",
  "julia bezerra": "dd291563-8d14-4978-8f3f-af03624813ac",
  "marcela alves": "edb49c5b-e28f-492c-9fbb-b9dbf1aaffa0",
  "gabriela bennazir": "6336060a-6609-48a7-8310-41f9fb4c96d5",
  "paula morais": "30608c51-708f-4caf-af24-3b07e0975152",
};

export function normalizarIdentificadorProfissional(valor) {
  return String(valor || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function resolverUuidProfissional(
  prof,
  index = 0,
  usuarioAtual = null,
  usuariosProfissionais = []
) {
  const usuarioIdDireto = String(prof?.usuario_id || "").trim();
  if (UUID_REGEX.test(usuarioIdDireto)) {
    return usuarioIdDireto;
  }

  const emailProf = normalizarIdentificadorProfissional(
    prof?.email_contato || prof?.email || ""
  );
  const nomeProf = normalizarIdentificadorProfissional(prof?.nome || "");

  if (Array.isArray(usuariosProfissionais) && usuariosProfissionais.length > 0) {
    const contaMatch = usuariosProfissionais.find((u) => {
      const emailAuth = normalizarIdentificadorProfissional(u?.email || "");
      const nomeAuth = normalizarIdentificadorProfissional(u?.nome || "");
      if (emailProf && emailAuth && emailProf === emailAuth) return true;
      if (nomeProf && nomeAuth && nomeProf === nomeAuth) return true;
      return false;
    });

    if (contaMatch?.id && UUID_REGEX.test(String(contaMatch.id).trim())) {
      return String(contaMatch.id).trim();
    }
  }

  if (nomeProf && UUID_POR_NOME_PROFISSIONAL[nomeProf]) {
    return UUID_POR_NOME_PROFISSIONAL[nomeProf];
  }

  const idStr = String(prof?.id || "").trim();
  if (UUID_REGEX.test(idStr)) return idStr;

  if (index === 0) {
    if (
      usuarioAtual?.perfil === "PROFISSIONAL" &&
      UUID_REGEX.test(String(usuarioAtual?.sub || ""))
    ) {
      return String(usuarioAtual.sub).trim();
    }
    return PROFISSIONAL_UUID_PADRAO;
  }

  const sufixo =
    idStr.replace(/\D/g, "").padStart(12, "0").slice(-12) ||
    String(index + 1).padStart(12, "0");
  return `00000000-0000-4000-8000-${sufixo}`;
}
