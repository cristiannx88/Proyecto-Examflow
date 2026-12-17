import { Link, NavLink, Outlet } from "react-router-dom";

import { useAuth } from "../auth/AuthContext";
import { ROLE_LABELS } from "../types";

// Marco común de las páginas con sesión iniciada: cabecera + contenido.
export function Layout() {
  const { user, logout } = useAuth();

  return (
    <div className="app">
      <header className="topbar">
        <Link to="/" className="brand">
          ExamFlow
        </Link>
        {/* NavLink marca como "active" el enlace de la página donde estás (para darle estilo). */}
        <nav className="topbar-nav">
          <NavLink to="/" end>
            Inicio
          </NavLink>
          <NavLink to="/courses">Cursos</NavLink>
        </nav>
        {user && (
          <div className="topbar-user">
            <span>
              {user.first_name} {user.last_name} · {ROLE_LABELS[user.role]}
            </span>
            {/* Al cerrar sesión, ProtectedRoute detecta que ya no hay usuario y redirige al login. */}
            <button type="button" className="button secondary" onClick={() => void logout()}>
              Cerrar sesión
            </button>
          </div>
        )}
      </header>
      <main className="content">
        <Outlet />
      </main>
    </div>
  );
}
