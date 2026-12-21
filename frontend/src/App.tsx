import PublicHome from './pages/PublicHome';
import Register from './pages/Register';
import Login from './pages/Login';
import ControlCentre from './pages/ControlCentre';

export default function App() {
  const path = window.location.pathname.replace(/\/$/, '') || '/';

  if (path === '/register') return <Register />;
  if (path === '/login') return <Login />;
  if (path === '/control-centre') return <ControlCentre />;
  return <PublicHome />;
}