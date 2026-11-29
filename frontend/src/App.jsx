import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { SocketProvider } from './context/SocketContext';
import { ThemeProvider } from './context/ThemeContext';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Usuarios from './pages/Usuarios';
import CajaChica from './pages/CajaChica';
import Autorizaciones from './pages/Autorizaciones';
import ForgotPassword from './pages/ForgotPassword';
import ResetPassword from './pages/ResetPassword';
import Chat from './pages/Chat';
import IpWhitelist from './pages/IpWhitelist';
import Auditoria from './pages/Auditoria';
import Diputados from './pages/Diputados';
import PresupuestoDiputados from './pages/PresupuestoDiputados';
import ReportesPresupuesto from './pages/ReportesPresupuesto';
import Viaticos from './pages/Viaticos';
import ViaticosMenu from './pages/ViaticosMenu';
import ViaticosSeguridad from './pages/ViaticosSeguridad';
import ViaticosReportes from './pages/ViaticosReportes';
import ConstanciaTransferencia from './pages/ConstanciaTransferencia';
import Ayudas from './pages/Ayudas';
import AyudasAlcaldias from './pages/AyudasAlcaldias';
import MapaAlcaldias from './pages/MapaAlcaldias';
import Alcaldes from './pages/Alcaldes';
import Proveedores from './pages/Proveedores';
import CheckList from './pages/CheckList';
import OrdenChecklist from './pages/OrdenChecklist';
import OrdenSapTransferencia from './pages/OrdenSapTransferencia';
import SapTransferencia from './pages/SapTransferencia';
import Bodegas from './pages/Bodegas';
import FardosConfites from './pages/FardosConfites';
import BusquedaAyudas from './pages/BusquedaAyudas';
import OrdenesPago from './pages/OrdenesPago';
import EstadoLiquidacion from './pages/EstadoLiquidacion';
import CumpleanosPage from './pages/CumpleanosPage';
import DifusionWhatsapp from './pages/DifusionWhatsapp';
import BeneficiariosAyuda from './pages/BeneficiariosAyuda';
import ImprimirFirma from './pages/ImprimirFirma';
import DosPasos from './pages/DosPasos';
import PrivateRoute from './components/PrivateRoute';
import RoleRoute from './components/RoleRoute';
import ModuleRoute from './components/ModuleRoute';

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <SocketProvider>
          <Routes>
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route path="/login" element={<Login />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/dashboard" element={<PrivateRoute><Dashboard /></PrivateRoute>} />
            <Route path="/usuarios" element={<ModuleRoute modulo="usuarios"><Usuarios /></ModuleRoute>} />
            <Route path="/caja" element={<ModuleRoute modulo="caja"><CajaChica /></ModuleRoute>} />
            <Route path="/autorizaciones" element={<ModuleRoute modulo="autorizaciones"><Autorizaciones /></ModuleRoute>} />
            <Route path="/chat" element={<ModuleRoute modulo="asistente-ia"><Chat /></ModuleRoute>} />
            <Route path="/ip-whitelist" element={<RoleRoute roles={['SUPER_ADMIN']}><IpWhitelist /></RoleRoute>} />
            <Route path="/auditoria" element={<RoleRoute roles={['SUPER_ADMIN']}><Auditoria /></RoleRoute>} />
            <Route path="/seguridad-2fa" element={<RoleRoute roles={['SUPER_ADMIN']}><DosPasos /></RoleRoute>} />
            <Route path="/diputados" element={<ModuleRoute modulo="diputados"><Diputados /></ModuleRoute>} />
            <Route path="/presupuesto-social" element={<ModuleRoute modulo="presupuesto-social"><PresupuestoDiputados /></ModuleRoute>} />
            <Route path="/reportes-presupuesto" element={<ModuleRoute modulo="reportes-presupuesto"><ReportesPresupuesto /></ModuleRoute>} />
            <Route path="/viaticos" element={<ModuleRoute modulo={['viaticos', 'viaticos-seguridad', 'viaticos-reportes']}><ViaticosMenu /></ModuleRoute>} />
            <Route path="/viaticos/internacional" element={<ModuleRoute modulo="viaticos"><Viaticos /></ModuleRoute>} />
            <Route path="/viaticos/seguridad-presidencia" element={<ModuleRoute modulo="viaticos-seguridad"><ViaticosSeguridad /></ModuleRoute>} />
            <Route path="/viaticos/estadisticas" element={<ModuleRoute modulo="viaticos-reportes"><ViaticosReportes /></ModuleRoute>} />
            <Route path="/constancia-transferencia" element={<ModuleRoute modulo="constancia-transferencia"><ConstanciaTransferencia /></ModuleRoute>} />
            <Route path="/ayudas" element={<ModuleRoute modulo="ayudas"><Ayudas /></ModuleRoute>} />
            <Route path="/ayudas-alcaldias" element={<ModuleRoute modulo="ayudas_alcaldias"><AyudasAlcaldias /></ModuleRoute>} />
            <Route path="/mapa-alcaldias" element={<ModuleRoute modulo="mapa-alcaldias"><MapaAlcaldias /></ModuleRoute>} />
            <Route path="/alcaldes" element={<ModuleRoute modulo="alcaldes"><Alcaldes /></ModuleRoute>} />
            <Route path="/proveedores" element={<ModuleRoute modulo="proveedores"><Proveedores /></ModuleRoute>} />
            <Route path="/checklist" element={<ModuleRoute modulo="checklist"><CheckList /></ModuleRoute>} />
            <Route path="/orden-checklist" element={<ModuleRoute modulo="orden-checklist"><OrdenChecklist /></ModuleRoute>} />
            <Route path="/sap-transferencia" element={<ModuleRoute modulo="sap-transferencia"><SapTransferencia /></ModuleRoute>} />
            <Route path="/orden-sap-transferencia" element={<ModuleRoute modulo="orden-sap-transferencia"><OrdenSapTransferencia /></ModuleRoute>} />
            <Route path="/bodegas" element={<ModuleRoute modulo="bodegas"><Bodegas /></ModuleRoute>} />
            <Route path="/fardos-confites" element={<ModuleRoute modulo="fardos-confites"><FardosConfites /></ModuleRoute>} />
            <Route path="/busqueda-ayudas" element={<ModuleRoute modulo="busqueda-ayudas"><BusquedaAyudas /></ModuleRoute>} />
            <Route path="/ordenes-pago" element={<ModuleRoute modulo="ordenes-pago"><OrdenesPago /></ModuleRoute>} />
            <Route path="/imprimir-firma" element={<ModuleRoute modulo="imprimir-firma"><ImprimirFirma /></ModuleRoute>} />
            <Route path="/cumpleanos-diputados" element={<ModuleRoute modulo="cumpleanos-diputados"><CumpleanosPage /></ModuleRoute>} />
            <Route path="/difusion-whatsapp" element={<ModuleRoute modulo="difusion-whatsapp"><DifusionWhatsapp /></ModuleRoute>} />
            <Route path="/beneficiarios-ayuda" element={<ModuleRoute modulo="beneficiarios-ayuda"><BeneficiariosAyuda /></ModuleRoute>} />
            <Route path="/estado-liquidacion" element={<ModuleRoute modulo="estado-liquidacion"><EstadoLiquidacion /></ModuleRoute>} />
          </Routes>
        </SocketProvider>
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}