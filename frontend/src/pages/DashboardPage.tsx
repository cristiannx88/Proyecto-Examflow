import { Link } from "react-router-dom";

import { useAuth } from "../auth/AuthContext";

const INTRO = {
  student: "Inscríbete en tus cursos con el código de invitación de tu profesor.",
  teacher: "Crea tus cursos, comparte el código de invitación y gestiona a tus estudiantes.",
  admin: "Revisa todos los cursos de la plataforma.",
};

export function DashboardPage() {
  const { user } = useAuth();
  if (user === null) return null; // no ocurre (la ruta está protegida), pero TypeScript lo exige

  return (
    <>
      <h1>Hola, {user.first_name}</h1>

      <section className="card">
        <h2>Cursos</h2>
        <p>{INTRO[user.role]}</p>
        <Link to="/courses" className="button inline">
          Ir a mis cursos
        </Link>
      </section>

      <p className="muted">Próximamente: evaluaciones, resultados y reportes.</p>
    </>
  );
}
