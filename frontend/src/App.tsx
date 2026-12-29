import PublicHome from './pages/PublicHome';
import Register from './pages/Register';
import Login from './pages/Login';
import SchoolLoginChoice from './pages/SchoolLoginChoice';
import CentralLogin from './pages/CentralLogin';
import ControlCentre from './pages/ControlCentre';
import ActivateSchoolAdmin from './pages/ActivateSchoolAdmin';
import ActivateSchoolStaff from './pages/ActivateSchoolStaff';
import SchoolStaffLogin from './pages/SchoolStaffLogin';
import SchoolStaffWorkspaceHome from './pages/SchoolStaffWorkspaceHome';
import StaffAttendanceWorkspace from './pages/StaffAttendanceWorkspace';
import SchoolWorkspaceHome from './pages/SchoolWorkspaceHome';
import SchoolModuleWorkspace from './pages/SchoolModuleWorkspace';
import ApplicationQueue from './pages/ApplicationQueue';
import ApplicationReview from './pages/ApplicationReview';
import { CentralAuthProvider } from './context/CentralAuthContext';
import './styles/central.css';

function CentralRoutes({ path }: { path: string }) {
  if (path === '/control-centre/login') return <CentralLogin />;
  const detailMatch = path.match(/^\/control-centre\/applications\/([^/]+)$/);
  if (detailMatch) {
    let applicationId = '';
    try { applicationId = decodeURIComponent(detailMatch[1]); } catch { applicationId = detailMatch[1]; }
    return <ApplicationReview applicationId={applicationId} />;
  }
  if (path === '/control-centre/applications') return <ApplicationQueue />;
  if (path === '/control-centre') return <ControlCentre />;
  return <CentralLogin />;
}

export default function App() {
  const path = window.location.pathname.replace(/\/$/, '') || '/';

  if (path.startsWith('/control-centre')) {
    return <CentralAuthProvider><CentralRoutes path={path} /></CentralAuthProvider>;
  }
  if (path === '/activate-school-admin') return <ActivateSchoolAdmin />;
  if (path === '/activate-staff-account') return <ActivateSchoolStaff />;
  if (path === '/staff/login') return <SchoolStaffLogin />;
  if (path === '/staff/attendance') return <StaffAttendanceWorkspace />;
  if (path === '/staff') return <SchoolStaffWorkspaceHome />;
  if (path === '/school') return <SchoolWorkspaceHome />;
  const schoolModuleMatch = path.match(/^\/school\/([^/]+)$/);
  if (schoolModuleMatch) return <SchoolModuleWorkspace moduleKey={schoolModuleMatch[1]} />;
  if (path === '/register') return <Register />;
  if (path === '/login/administrator') return <Login />;
  if (path === '/login') return <SchoolLoginChoice />;
  return <PublicHome />;
}
