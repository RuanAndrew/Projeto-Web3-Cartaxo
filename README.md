# Sistema de Gestão para Clínica Multiprofissional

> [!IMPORTANT]
> **Aplicação disponível para demonstração**
>
> A aplicação está publicada na AWS e pode ser acessada pelo endereço:
>
> **[http://54.145.207.146](http://54.145.207.146)**
>
> **Aviso sobre o OrientaSaúde (Chatbot/RAG):** O assistente virtual OrientaSaúde está temporariamente indisponível na versão publicada. Estamos trabalhando na resolução desse problema. Essa limitação não impede o acesso nem a utilização das demais funcionalidades do sistema, que permanecem disponíveis para demonstração e avaliação.
>
> **Observação:** O ambiente está hospedado no AWS Academy Learner Lab e sua disponibilidade está sujeita ao período de funcionamento do laboratório.

### Credenciais de acesso para testes

Utilize os perfis abaixo para testar a aplicação (tanto na versão publicada em **[http://54.145.207.146](http://54.145.207.146)** quanto localmente em `http://localhost:5173`):

| Perfil | E-mail | Senha |
| :--- | :--- | :--- |
| Administrador | `admin@clinica.dev` | `admin123` |
| Médico / Profissional | `profissional@clinica.dev` | `prof123` |
| Atendente / Recepção | `atendente@clinica.dev` | `atende123` |
| Paciente | `paciente@clinica.dev` | `paciente123` |

> [!NOTE]
> Credenciais destinadas apenas para desenvolvimento, demonstração e avaliação. Altere-as em ambientes de produção.

### Sobre o projeto
O sistema é uma plataforma web de gestão para uma clínica de múltiplas especialidades, desenvolvida com arquitetura de microsserviços. Seu objetivo é centralizar o cadastro de pacientes e profissionais de saúde, o agendamento de consultas, o gerenciamento de prontuários eletrônicos e o acompanhamento dos tratamentos.

A plataforma busca facilitar a organização dos atendimentos, permitindo o registro de informações clínicas, a consulta ao histórico dos pacientes e o gerenciamento de documentos, exames e exercícios terapêuticos, conforme as necessidades de cada especialidade.

A arquitetura foi planejada para manter os serviços independentes, facilitar a manutenção e permitir a evolução do sistema.

### Status do projeto
Projeto acadêmico em desenvolvimento e validação, com foco na aplicação prática de arquitetura de microsserviços, desenvolvimento web, persistência de dados, integração entre APIs e testes de software.

---

### Como rodar o projeto

#### Requisitos
- Node.js e npm
- Docker e Docker Compose
- Repositório **[OrientaSaúde RAG](https://github.com/mahsalves/orienta-saude-rag)** (necessário caso queira utilizar o assistente virtual no chat)

#### 1. Backend (Microsserviços via Docker Compose)
Na raiz do repositório:
```bash
docker compose up -d --build
```

#### 2. Frontend
Em outro terminal, acesse a pasta `frontend`, instale as dependências e inicie o servidor de desenvolvimento:
```bash
cd frontend
npm install
npm run dev
```

#### 3. Testes automatizados e verificação ponta a ponta
Na raiz do repositório (com os contêineres ativos):
```powershell
.\rodar_testes.ps1
```

#### 4. Assistente Virtual OrientaSaúde (Chat com IA)
Para habilitar o funcionamento completo do chat integrado na interface (`ChatOrientaSaude.jsx`), é necessário rodar localmente o backend do agente de IA:
1. Clone e configure o repositório do agente seguindo o `README.md` oficial em:
   **[https://github.com/mahsalves/orienta-saude-rag](https://github.com/mahsalves/orienta-saude-rag)**
2. Suba o servidor FastAPI do agente na porta `8010` (conforme instruções do repositório):
   ```bash
   uvicorn src.api_agente:app --host 127.0.0.1 --port 8010 --reload
   ```
3. Com o frontend e os serviços da clínica ativos, abra o ícone do **OrientaSaúde** na aplicação.

> **Aviso de responsabilidade clínica:** O OrientaSaúde é um assistente baseado em Inteligência Artificial e pode cometer erros. As orientações fornecidas têm caráter informativo e de apoio ao agendamento, não substituindo avaliação médica profissional.

---

### Integrantes
- Jennifer de Oliveira
- Marcela Helena
- João Pedro
- Ruan Andrew
- Heder Matheus
- Helmer Barcelos
- João Barbosa

## Funcionalidades do Sistema
- **Gestão de Pacientes e Prontuários**: Cadastro, consulta e atualização dos dados pessoais e informações de contato dos pacientes.
- **Gestão de Profissionais**: Cadastro de médicos e profissionais de saúde, especialidades e equipe administrativa, com controle dinâmico de agendas.
- **Agendamento**: Marcação, remarcação e cancelamento de consultas, com verificação de disponibilidade de horários e prevenção de conflitos.
- **Prontuário Eletrônico**: Registro de anamneses, evoluções clínicas e histórico de atendimentos, permitindo o acompanhamento do paciente ao longo do tratamento.
- **Evolução Multimídia**: Upload e armazenamento seguro (via AWS S3) de gravações de voz e vídeos curtos, permitindo aos fonoaudiólogos comparar visualmente e auditivamente o "antes e depois" do tratamento, respeitando as permissões de acesso.
- **Gestão de Receitas e Exames**: Registro e consulta de receitas, solicitações de exames e respectivos resultados.
- **Exercícios Terapêuticos**: Cadastro e prescrição de exercícios, com registro da realização e acompanhamento da evolução dos pacientes.
- **Controle de Acesso**: Autenticação de usuários e gerenciamento de permissões de acordo com seus perfis.
- **Portal do Paciente**: Acesso às informações e funcionalidades disponibilizadas ao paciente, conforme suas permissões, incluindo consultas agendadas, histórico e documentos disponíveis.
- **Assistente Virtual (OrientaSaúde)**: Chat integrado ao portal para triagem inicial de dúvidas e consulta/gestão de agendamentos, integrado ao serviço [orienta-saude-rag](https://github.com/mahsalves/orienta-saude-rag).
- **Comunicação Integrada**: Envio de notificações e lembretes automatizados aos pacientes.

## Tecnologias Usadas
| Categoria | Tecnologias |
|---|---|
| Frontend | HTML5, CSS3, JavaScript, React (SPA), Tailwind CSS |
| Backend | Python via FastAPI (Microsserviços) |
| IA / Assistente Virtual | Python, FastAPI, RAG ([orienta-saude-rag](https://github.com/mahsalves/orienta-saude-rag)) |
| Bancos de Dados | PostgreSQL (uma instância por serviço) |
| Cache e Sessão | Redis |
| Infraestrutura e Cloud | Docker, Docker Compose |
| Observabilidade | Prometheus, Grafana, OpenTelemetry |
| CI/CD e Qualidade | GitHub Actions, Pytest |

## Arquitetura de Software
O sistema adota uma arquitetura orientada a Microsserviços, desenhada sob as diretrizes do Domain-Driven Design (DDD) para focar em agregados, entidades e serviços de domínio. A proposta busca reduzir o acoplamento entre os componentes, facilitar o desenvolvimento independente e permitir a manutenção e evolução de cada serviço.
- **API Gateway**: Ponto único de entrada e roteamento para os serviços internos.
- **Domínios**: Organizados em serviços independentes para autenticação, pacientes, profissionais, agendamentos, prontuários, documentos e exercícios terapêuticos.
- **Comunicação Síncrona**: Interações diretas entre serviços via REST/HTTP utilizando FastAPI.
- **Comunicação Assíncrona**: Processamento em background e eventos geridos por mensageria com RabbitMQ.
- **Persistência de Dados**: Cada microsserviço é responsável pelos próprios dados, utilizando PostgreSQL para persistência. A separação dos dados preserva a autonomia dos serviços e evita dependências diretas entre suas estruturas internas. O Redis é utilizado para cache e gerenciamento de sessões conforme a necessidade do sistema.

## Microsserviços
- **Serviço de Autenticação e Usuários**: Responsável pela autenticação, pelos perfis de acesso e pelas permissões dos usuários.
- **Serviço de Pacientes**: Responsável pelo cadastro e gerenciamento dos dados dos pacientes.
- **Serviço de Profissionais**: Responsável pelo cadastro dos profissionais de saúde, suas especialidades e informações de disponibilidade.
- **Serviço de Agendamentos**: Responsável pelo gerenciamento das consultas, incluindo marcação, remarcação, cancelamento e disponibilidade de horários.
- **Serviço de Prontuários Clínicos**: Responsável pelo registro de anamneses, evoluções clínicas e históricos de atendimento, incluindo informações específicas das especialidades atendidas.
- **Serviço de Documentos Clínicos**: Responsável pelo gerenciamento de receitas, exames e arquivos associados aos atendimentos.
- **Serviço de Exercícios Terapêuticos**: Responsável pelo gerenciamento dos exercícios prescritos e pelo acompanhamento da realização e evolução dos pacientes.

## Práticas de Engenharia e Qualidade
O ciclo de desenvolvimento segue os seguintes princípios:
- **Garantia de Qualidade (QA)**: Implementação de Testes Unitários, de Integração e End-to-End (E2E), com monitoramento constante da Cobertura de Código.
- **DevOps e Integração Contínua**: Uso de contêineres para padronização de ambientes e GitHub Actions para esteiras automatizadas de CI/CD.
- **Controle de Versão**: Fluxo baseado em branches com `main` (produção), `develop` (integração) e `feature/` (desenvolvimento).
- **Revisão de Código**: Nenhuma alteração é mesclada sem um Pull Request aprovado e commits seguindo o padrão Conventional Commits.
- **Padrões de Projeto**: Escrita baseada em Clean Code e princípios SOLID para garantir um sistema modular e testável.
- **Gestão Ágil**: Acompanhamento de backlog e entregas utilizando quadros Kanban no GitHub Projects, aplicando também cerimônias e técnicas do framework Scrum.

**Link para apresentação:**  https://docs.google.com/presentation/d/1Q2O5XkznaLyYuNdKp9c64o7jujm8oJLBRGWx-KrRNWo/edit?usp=sharing 
