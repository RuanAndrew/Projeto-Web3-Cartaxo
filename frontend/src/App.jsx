import { useEffect, useState } from "react";
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";

import { Pacientes, PatientProfile } from "./pages/Pacientes.jsx";
import PerfilConta from "./pages/PerfilConta.jsx";
import { ToastProvider } from "./components/ToastProvider.jsx";
import ChatOrientaSaude from "./components/ChatOrientaSaude.jsx";
import { API_URL } from "./config/env.js";
import {
  lerPayload,
  obterToken,
  removerSessao,
} from "./utils/auth.js";

import Login from "./pages/Login.jsx";
import Agenda from "./pages/Agenda.jsx";
import HistoricoAgenda from "./pages/HistoricoAgenda.jsx";
import Prontuario from "./pages/Prontuario.jsx";
import Prontuarios from "./pages/Prontuarios.jsx";
import Portal from "./pages/Portal.jsx";
import Receitas from "./pages/Receitas.jsx";
import EspecialidadesAdmin from "./pages/admin/EspecialidadesAdmin.jsx";
import ProfissionaisAdmin from "./pages/admin/ProfissionaisAdmin.jsx";
import AgendaConfigAdmin from "./pages/admin/AgendaConfigAdmin.jsx";
import AgendaCalendarioAdmin from "./pages/admin/AgendaCalendarioAdmin.jsx";
import CadastroUsuariosAdmin from "./pages/admin/CadastroUsuariosAdmin.jsx";
import ListaUsuariosAdmin from "./pages/admin/ListaUsuariosAdmin.jsx";

import AdminLayout from "./layouts/AdminLayout/index.jsx";
import ReceptionLayout from "./layouts/ReceptionLayout/index.jsx";
import DoctorLayout from "./layouts/DoctorLayout/index.jsx";
import PatientLayout from "./layouts/PatientLayout/index.jsx";
import ExerciciosMedico from "./pages/ExerciciosMedico.jsx";
import ExerciciosPaciente from "./pages/ExerciciosPaciente.jsx";

const ABA_LOGIN_POR_PERFIL = {
  ADMIN: {
    role: "admin",
    nome: "Admin",
  },
  ATENDENTE: {
    role: "attendant",
    nome: "Atendente",
  },
  PROFISSIONAL: {
    role: "doctor",
    nome: "Médico",
  },
  PACIENTE: {
    role: "patient",
    nome: "Paciente",
  },
};

function RotaProtegida({ perfisPermitidos, children }) {
  const location = useLocation();
  const token = obterToken();
  const payload = token ? lerPayload(token) : null;
  const perfilAtual = payload?.perfil ? String(payload.perfil).toUpperCase() : null;

  const [validandoBackend, setValidandoBackend] = useState(true);
  const [sessaoValidaBackend, setSessaoValidaBackend] = useState(true);

  const autorizadoLocal =
    Boolean(token) &&
    Boolean(perfilAtual) &&
    perfisPermitidos.includes(perfilAtual);

  useEffect(() => {
    let ativo = true;
    async function validarNoServidor() {
      if (!autorizadoLocal || !token) {
        if (ativo) setValidandoBackend(false);
        return;
      }
      try {
        const resp = await fetch(`${API_URL}/auth/validate`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!ativo) return;
        if (!resp.ok) {
          removerSessao();
          setSessaoValidaBackend(false);
        } else {
          const dados = await resp.json();
          const perfilServidor = String(dados?.perfil || "").toUpperCase();
          if (!dados?.valido || !perfisPermitidos.includes(perfilServidor)) {
            setSessaoValidaBackend(false);
          } else {
            setSessaoValidaBackend(true);
          }
        }
      } catch {
        // Se o auth-service estiver temporariamente indisponível, mantém a validação do JWT local
        if (ativo) setSessaoValidaBackend(true);
      } finally {
        if (ativo) setValidandoBackend(false);
      }
    }
    validarNoServidor();
    return () => {
      ativo = false;
    };
  }, [autorizadoLocal, token, location.pathname, perfisPermitidos]);

  const infoAlvo = ABA_LOGIN_POR_PERFIL[perfisPermitidos[0]] || {
    role: "doctor",
    nome: perfisPermitidos[0],
  };

  if (!autorizadoLocal || (!validandoBackend && !sessaoValidaBackend)) {
    return (
      <Navigate
        to="/"
        replace
        state={{
          requiredRole: infoAlvo.role,
          aviso: `Autenticação necessária: faça login com uma conta de ${infoAlvo.nome} para acessar esta área.`,
        }}
      />
    );
  }

  return children;
}

function ChatOrientaSaudeProtegido() {
  const location = useLocation();
  if (location.pathname === "/") return null;

  const token = obterToken();
  const payload = token ? lerPayload(token) : null;
  const perfilAtual = payload?.perfil ? String(payload.perfil).toUpperCase() : null;

  if (!token || !["PACIENTE", "ATENDENTE"].includes(perfilAtual)) {
    return null;
  }

  return <ChatOrientaSaude />;
}

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <Routes>
          <Route path="/" element={<Login />} />

          {/* PAINEL DO ADMINISTRADOR (EXCLUSIVO PARA PERFIL ADMIN AUTENTICADO) */}
          <Route
            path="/admin"
            element={
              <RotaProtegida perfisPermitidos={["ADMIN"]}>
                <AdminLayout />
              </RotaProtegida>
            }
          >
            <Route
              index
              element={<Navigate to="/admin/cadastro" replace />}
            />
            <Route
              path="cadastro"
              element={<CadastroUsuariosAdmin />}
            />
            <Route
              path="usuarios"
              element={<ListaUsuariosAdmin />}
            />
          </Route>

          {/* CENTRAL DE RECEPÇÃO (EXCLUSIVO PARA PERFIL ATENDENTE AUTENTICADO) */}
          <Route
            path="/recepcao"
            element={
              <RotaProtegida perfisPermitidos={["ATENDENTE"]}>
                <ReceptionLayout />
              </RotaProtegida>
            }
          >
            <Route
              index
              element={<Navigate to="/recepcao/agenda" replace />}
            />
            <Route path="agenda" element={<AgendaConfigAdmin />} />
            <Route
              path="agenda/calendario"
              element={<AgendaCalendarioAdmin />}
            />
            <Route path="/exercicios" element={<ExerciciosMedico />} />

            <Route
              path="profissionais"
              element={<ProfissionaisAdmin />}
            />
            <Route
              path="especialidades"
              element={<EspecialidadesAdmin />}
            />
          </Route>

          {/* CENTRAL DE RECEPÇÃO (EXCLUSIVO PARA PERFIL ATENDENTE AUTENTICADO) */}
          <Route
            path="/recepcao"
            element={
              <RotaProtegida perfisPermitidos={["ATENDENTE"]}>
                <ReceptionLayout />
              </RotaProtegida>
            }
        >
            <Route index element={<Navigate to="/recepcao/agenda" replace />} />
            <Route path="agenda" element={<AgendaConfigAdmin />} />
            <Route path="agenda/calendario" element={<AgendaCalendarioAdmin />} />
            <Route path="pacientes" element={<Pacientes />} />
            <Route path="profissionais" element={<ProfissionaisAdmin />} />
            <Route path="especialidades" element={<EspecialidadesAdmin />} />
            <Route path="perfil" element={<PerfilConta />} />
          </Route>

          {/* REDIRECIONAMENTOS DE COMPATIBILIDADE */}
          <Route
            path="/admin/agenda"
            element={<Navigate to="/recepcao/agenda" replace />}
          />
          <Route
            path="/admin/agenda/calendario"
            element={<Navigate to="/recepcao/agenda/calendario" replace />}
          />
          <Route
            path="/admin/pacientes"
            element={<Navigate to="/recepcao/pacientes" replace />}
          />
          <Route
            path="/admin/profissionais"
            element={<Navigate to="/recepcao/profissionais" replace />}
          />
          <Route
            path="/admin/especialidades"
            element={<Navigate to="/recepcao/especialidades" replace />}
          />

          {/* ÁREA MÉDICA (EXCLUSIVO PARA PERFIL PROFISSIONAL AUTENTICADO) */}
          <Route
            element={
              <RotaProtegida perfisPermitidos={["PROFISSIONAL"]}>
                <DoctorLayout />
              </RotaProtegida>
            }
          >
            <Route path="/agenda" element={<Agenda />} />
            <Route path="/historico" element={<HistoricoAgenda />} />
            <Route path="/agenda/historico" element={<HistoricoAgenda />} />
            <Route
              path="/prontuarios"
              element={<Prontuarios />}
            />
            <Route
              path="/prontuario/:id"
              element={<Prontuario />}
            />
            <Route path="/exercicios" element={<ExerciciosMedico />} />
          </Route>

          {/* ÁREA MÉDICA (EXCLUSIVO PARA PERFIL PROFISSIONAL AUTENTICADO) */}
          <Route
            element={
              <RotaProtegida perfisPermitidos={["PROFISSIONAL"]}>
                <DoctorLayout />
              </RotaProtegida>
            }
          >
            <Route path="/agenda" element={<Agenda />} />
            <Route path="/historico" element={<HistoricoAgenda />} />
            <Route path="/agenda/historico" element={<HistoricoAgenda />} />
            <Route path="/prontuarios" element={<Prontuarios />} />
            <Route path="/prontuario/:id" element={<Prontuario />} />
            <Route path="/medico/perfil" element={<PerfilConta />} />
          </Route>

          <Route
            path="/pacientes"
            element={<Navigate to="/recepcao/pacientes" replace />}
          />

          {/* PORTAL DO PACIENTE (EXCLUSIVO PARA PERFIL PACIENTE AUTENTICADO) */}
          <Route
            element={
              <RotaProtegida perfisPermitidos={["PACIENTE"]}>
                <PatientLayout />
              </RotaProtegida>
            }
          >
            <Route path="/portal" element={<Portal />} />
            <Route path="/portal/receitas" element={<Receitas />} />
            <Route path="/portal/exercicios" element={<ExerciciosPaciente />} />
            <Route path="/perfil" element={<PatientProfile />} />
          </Route>

          <Route
            path="*"
            element={<Navigate to="/" replace />}
          />
        </Routes>
        <ChatOrientaSaudeProtegido />
      </ToastProvider>
    </BrowserRouter>
  );
}
