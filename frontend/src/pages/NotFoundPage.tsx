import { Link } from "react-router-dom";

export function NotFoundPage() {
  return (
    <div className="auth-page">
      <div className="card auth-card">
        <h1>Página no encontrada</h1>
        <p>La dirección que buscas no existe.</p>
        <Link to="/">Volver al inicio</Link>
      </div>
    </div>
  );
}
