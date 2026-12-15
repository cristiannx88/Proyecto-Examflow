import { Navigate, Outlet, useLocation } from "react-router-dom";
import type { Location } from "react-router-dom";

import type { Role } from "../types";
import { useAuth } from "./AuthContext";

// Cuando alguien sin sesión intenta entrar a una página protegida, lo mandamos al login
// y guardamos a dónde quería ir (`state.from`) para volver ahí después de iniciar sesión.
interface LocationState {
  from?: { pathname: string };
}

function getRedirectPath(location: Location): string {
  // `location.state` no tiene tipo conocido, así que le decimos a TypeScript qué esperamos (`as`).
  const state = location.state as LocationState | null;
  return state?.from?.pathname ?? "/";
}

function LoadingScreen() {
  return <p className="screen-message">Cargando…</p>;
}

// Protege un grupo de rutas: solo entra quien tenga sesión (y, opcionalmente, el rol correcto).
// <Outlet /> es el lugar donde React Router dibuja la ruta hija que corresponda.
export function ProtectedRoute({ roles }: { roles?: Role[] }) {
  const { status, user } = useAuth();
  const location = useLocation();

  if (status === "loading") return <LoadingScreen />;
  if (user === null) return <Navigate to="/login" replace state={{ from: location }} />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />;
  return <Outlet />;
}

// Lo contrario: login y registro solo son para quien NO tiene sesión.
export function PublicOnlyRoute() {
  const { status, user } = useAuth();
  const location = useLocation();

  if (status === "loading") return <LoadingScreen />;
  if (user !== null) return <Navigate to={getRedirectPath(location)} replace />;
  return <Outlet />;
}
