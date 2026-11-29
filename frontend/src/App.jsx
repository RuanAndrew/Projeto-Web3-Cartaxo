import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
} from "react-router-dom";

import { Pacientes, PatientProfile } from "./pages/Pacientes.jsx";
import { ToastProvider } from "./components/ToastProvider.jsx";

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

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <Routes>
          <Route path="/" element={<Login />} />

          {/* NOVO PAINEL DO ADMINISTRADOR: CADASTRO DE CONTAS/SENHAS E LISTA DE USUÁRIOS */}
          <Route path="/admin" element={<AdminLayout />}>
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

          {/* CENTRAL DE RECEPÇÃO (ATENDENTE) */}
          <Route path="/recepcao" element={<ReceptionLayout />}>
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

          {/* ÁREA MÉDICA */}
          <Route element={<DoctorLayout />}>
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

          <Route
            path="/pacientes"
            element={<Navigate to="/recepcao/pacientes" replace />}
          />

          {/* PORTAL DO PACIENTE */}
          <Route element={<PatientLayout />}>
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
      </ToastProvider>
    </BrowserRouter>
  );
}
