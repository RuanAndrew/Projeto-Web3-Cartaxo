import os

# URL de conexão lida do ambiente (definida no docker-compose.yml).
# O valor padrão permite rodar localmente com o banco exposto na porta 5437.
DATABASE_URL: str = os.getenv(
    "DATABASE_URL",
    "postgresql+psycopg://profissionais_user:profissionais_pass@localhost:5438/profissionais_db",
)

RABBITMQ_URL: str = os.getenv(
    "RABBITMQ_URL", "amqp://clinica:clinica123@localhost:5672/"
)

JWT_SECRET_KEY: str = os.getenv("JWT_SECRET_KEY", "changeme-super-secret")
JWT_ALGORITHM: str = os.getenv("JWT_ALGORITHM", "HS256")
