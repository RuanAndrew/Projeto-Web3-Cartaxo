import re


def validar_cpf(valor: str) -> str:
    """Valida os dígitos verificadores do CPF e devolve apenas os 11 dígitos.

    Mesmo algoritmo usado pelo pacientes-service; os serviços não compartilham
    código, então a regra é replicada aqui de propósito.
    """
    cpf = re.sub(r"\D", "", valor or "")
    if len(cpf) != 11 or cpf == cpf[0] * 11:
        raise ValueError("CPF inválido")
    for tamanho in (9, 10):
        total = sum(int(cpf[i]) * (tamanho + 1 - i) for i in range(tamanho))
        digito = (total * 10 % 11) % 10
        if digito != int(cpf[tamanho]):
            raise ValueError("CPF inválido")
    return cpf
