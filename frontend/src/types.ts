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

// Debe coincidir con PAGE_SIZE del backend (config/settings.py).
export const PAGE_SIZE = 20;

export interface CourseInput {
  name: string;
  description: string;
}

// `Partial<...>` hace opcionales todos los campos: sirve para editar solo algunos (PATCH).
export type CourseChanges = Partial<CourseInput> & { is_archived?: boolean };

export interface StudentSummary {
  id: number;
  email: string;
  first_name: string;
  last_name: string;
}

// Una inscripción: un estudiante dentro de un curso.
export interface Enrollment {
  id: number;
  student: StudentSummary;
  enrolled_at: string;
}

// ---------- Banco de preguntas ----------
export type QuestionType = "multiple_choice" | "true_false" | "short_answer";

export const QUESTION_TYPES: QuestionType[] = ["multiple_choice", "true_false", "short_answer"];

export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  multiple_choice: "Opción múltiple",
  true_false: "Verdadero/Falso",
  short_answer: "Respuesta corta",
};

// Una alternativa tal como la devuelve el backend al profesor (incluye cuál es la correcta).
export interface Choice {
  id: number;
  text: string;
  is_correct: boolean;
}

export interface Question {
  id: number;
  course: number;
  type: QuestionType;
  text: string;
  explanation: string;
  choices: Choice[];
  accepted_answers: string[];
  is_archived: boolean;
  // true cuando la pregunta forma parte de una evaluación publicada: solo se puede archivar.
  is_locked: boolean;
  created_at: string;
}

export interface ChoiceInput {
  text: string;
  is_correct: boolean;
}

// Lo que se envía al backend para crear o editar una pregunta. Según el tipo se usa
// `choices` (opción múltiple), `true_false_answer` (verdadero/falso) o `accepted_answers`.
export interface QuestionPayload {
  course?: number; // solo al crear
  type?: QuestionType; // solo al crear
  text: string;
  explanation: string;
  choices?: ChoiceInput[];
  true_false_answer?: boolean;
  accepted_answers?: string[];
  is_archived?: boolean;
}

export type QuestionChanges = Partial<QuestionPayload>;

// ---------- Evaluaciones ----------
export type ExamStatus = "draft" | "scheduled" | "open" | "closed";

export const EXAM_STATUS_LABELS: Record<ExamStatus, string> = {
  draft: "Borrador",
  scheduled: "Programada",
  open: "Abierta",
  closed: "Cerrada",
};

// Resumen de una pregunta dentro de una evaluación (nunca incluye las respuestas correctas).
export interface QuestionSummary {
  id: number;
  type: QuestionType;
  text: string;
}

export interface ExamQuestionItem {
  question: QuestionSummary;
  points: string; // el backend envía los decimales como texto: "2.00"
  position: number;
}

// La evaluación tal como la ve su profesor.
export interface Exam {
  id: number;
  course: number;
  title: string;
  description: string;
  opens_at: string;
  closes_at: string;
  duration_minutes: number;
  max_attempts: number;
  is_published: boolean;
  status: ExamStatus; // lo calcula el servidor con su propio reloj
  questions_count: number;
  total_points: string;
  questions: ExamQuestionItem[];
  created_at: string;
}

export interface ExamQuestionInput {
  question: number; // id de la pregunta del banco
  points: string;
}

export interface ExamPayload {
  course?: number; // solo al crear
  title: string;
  description: string;
  opens_at: string;
  closes_at: string;
  // Estos tres solo se envían mientras la evaluación es un borrador:
  duration_minutes?: number;
  max_attempts?: number;
  questions?: ExamQuestionInput[];
}

export type ExamChanges = Partial<ExamPayload>;
