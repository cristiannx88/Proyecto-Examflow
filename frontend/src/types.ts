// Aquí describimos, con TypeScript, la FORMA de los datos que devuelve el backend.
// Un `type` o `interface` no existe en el programa final: solo sirve para que el editor
// y el compilador te avisen si usas mal un dato (por ejemplo, escribir `user.nombre`
// cuando el campo real se llama `first_name`).

// Un "union type": el valor solo puede ser uno de estos tres textos.
export type Role = "admin" | "teacher" | "student";

export const ROLE_LABELS: Record<Role, string> = {
  admin: "Administrador",
  teacher: "Profesor",
  student: "Estudiante",
};

export interface User {
  id: number;
  email: string;
  first_name: string;
  last_name: string;
  role: Role;
  date_joined: string;
}

export interface LoginResponse {
  access: string;
  user: User;
}

export interface RegisterInput {
  email: string;
  password: string;
  first_name: string;
  last_name: string;
}

// Formato de las listas paginadas de Django REST Framework.
// `<T>` es un "genérico": Paginated<Course> es una página cuyos resultados son cursos.
export interface Paginated<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export interface Course {
  id: number;
  name: string;
  description: string;
  teacher: { id: number; name: string };
  // El `?` significa "opcional": el estudiante no recibe estos dos campos.
  invite_code?: string;
  students_count?: number;
  is_archived: boolean;
  created_at: string;
}
