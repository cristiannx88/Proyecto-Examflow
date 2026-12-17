import { Link } from "react-router-dom";

// Aviso simple para cuando la dirección tiene un parámetro inválido (ej. /courses/abc).
export function NotFoundMessage({ message = "Página no encontrada." }: { message?: string }) {
  return (
    <>
      <p className="alert error">{message}</p>
      <Link to="/courses">← Volver a mis cursos</Link>
    </>
  );
}
