#!/usr/bin/env bash

set -Eeuo pipefail

LOG_FILE="/var/log/clinica-user-data.log"

exec > >(tee -a "${LOG_FILE}" | logger -t clinica-user-data -s 2>/dev/console) 2>&1

trap 'status=$?; echo "[ERRO] Bootstrap falhou na linha ${LINENO}. Código: ${status}"; exit "$status"' ERR

echo "============================================================"
echo " Iniciando preparação da EC2 - Clínica Multiprofissional"
echo " Data: $(date)"
echo "============================================================"

if [[ "${EUID}" -ne 0 ]]; then
    echo "[ERRO] Este script precisa ser executado como root."
    exit 1
fi

source /etc/os-release

if [[ "${ID}" != "ubuntu" || "${VERSION_ID}" != "24.04" ]]; then
    echo "[ERRO] Sistema operacional incompatível."
    echo "Esperado: Ubuntu 24.04 LTS"
    echo "Encontrado: ${PRETTY_NAME}"
    exit 1
fi

export DEBIAN_FRONTEND=noninteractive

echo "[1/6] Atualizando pacotes..."

apt-get update

echo "[2/6] Instalando dependências..."

apt-get install -y --no-install-recommends \
    ca-certificates \
    curl


echo "[3/6] Configurando repositório oficial do Docker..."

install -m 0755 -d /etc/apt/keyrings

curl -fsSL \
    https://download.docker.com/linux/ubuntu/gpg \
    -o /etc/apt/keyrings/docker.asc

chmod a+r /etc/apt/keyrings/docker.asc

cat > /etc/apt/sources.list.d/docker.sources <<EOF
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: ${UBUNTU_CODENAME:-${VERSION_CODENAME}}
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
EOF

apt-get update


echo "[4/6] Instalando Docker Engine e Docker Compose..."

apt-get install -y \
    docker-ce \
    docker-ce-cli \
    containerd.io \
    docker-buildx-plugin \
    docker-compose-plugin


echo "[5/6] Habilitando serviço Docker..."

systemctl enable --now docker

if ! systemctl is-active --quiet docker; then
    echo "[ERRO] Docker não iniciou corretamente."
    exit 1
fi

echo "[6/6] Preparando diretórios da aplicação..."

if id ubuntu &>/dev/null; then
    usermod -aG docker ubuntu

    install -d -m 0755 -o ubuntu -g ubuntu /opt/clinica
    install -d -m 0755 -o ubuntu -g ubuntu /opt/clinica/deploy
else
    echo "[AVISO] Usuário ubuntu não encontrado."
    install -d -m 0755 /opt/clinica
fi

echo "============================================================"
echo " Verificação da instalação"
echo "============================================================"

docker --version
docker compose version
docker buildx version

systemctl status docker --no-pager

echo "============================================================"
echo " Bootstrap concluído com sucesso!"
echo " Diretório da aplicação: /opt/clinica"
echo " Log: ${LOG_FILE}"
echo "============================================================"