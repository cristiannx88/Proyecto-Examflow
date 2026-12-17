import { fromInputValue, toInputValue } from "../../lib/datetime";
import type { Exam, ExamPayload, QuestionSummary } from "../../types";

// Lógica del formulario de evaluaciones SIN React (igual que en el banco de preguntas):
// es más fácil de leer y de probar, y el componente queda corto.

export const DEFAULT_POINTS = "1";
export const MAX_DURATION_MINUTES = 600;
export const MAX_ATTEMPTS_LIMIT = 10;

export interface SelectedQuestion {
  question: QuestionSummary;
  points: string; // texto, porque es lo que escribe el usuario en el campo
}

export interface ExamFormValues {
  title: string;
  description: string;
  opensAt: string; // formato del campo datetime-local: "2026-03-05T14:30"
  closesAt: string;
  durationMinutes: string;
  maxAttempts: string;
  questions: SelectedQuestion[];
}

export function emptyExamValues(): ExamFormValues {
  return {
    title: "",
    description: "",
    opensAt: "",
    closesAt: "",
    durationMinutes: "60",
    maxAttempts: "1",
    questions: [],
  };
}

export function valuesFromExam(exam: Exam): ExamFormValues {
  return {
    title: exam.title,
    description: exam.description,
    opensAt: toInputValue(exam.opens_at),
    closesAt: toInputValue(exam.closes_at),
    durationMinutes: String(exam.duration_minutes),
    maxAttempts: String(exam.max_attempts),
    questions: exam.questions.map((item) => ({ question: item.question, points: item.points })),
  };
}

// ----- operaciones sobre la lista de preguntas elegidas -----
// Todas devuelven una lista NUEVA (no modifican la original): así React detecta el cambio.

export function addQuestion(list: SelectedQuestion[], question: QuestionSummary): SelectedQuestion[] {
  if (list.some((item) => item.question.id === question.id)) return list;
  return [...list, { question, points: DEFAULT_POINTS }];
}

export function removeQuestion(list: SelectedQuestion[], index: number): SelectedQuestion[] {
  return list.filter((_, i) => i !== index);
}

export function moveQuestion(
  list: SelectedQuestion[],
  index: number,
  direction: -1 | 1,
): SelectedQuestion[] {
  const target = index + direction;
  if (target < 0 || target >= list.length) return list;
  const next = [...list];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

export function setPoints(list: SelectedQuestion[], index: number, points: string): SelectedQuestion[] {
  return list.map((item, i) => (i === index ? { ...item, points } : item));
}

export function totalPoints(list: SelectedQuestion[]): number {
  return list.reduce((sum, item) => sum + (Number(item.points) || 0), 0);
}

// ----- validación y envío -----
function isIntegerInRange(text: string, min: number, max: number): boolean {
  if (text.trim() === "") return false;
  const value = Number(text);
  return Number.isInteger(value) && value >= min && value <= max;
}

// `published` = la evaluación ya está publicada: solo se validan los campos editables.
export function validateExamValues(values: ExamFormValues, published: boolean): string | null {
  if (values.title.trim() === "") return "Escribe un título para la evaluación.";
  if (values.opensAt === "" || values.closesAt === "") {
    return "Indica la fecha de apertura y la de cierre.";
  }
  if (new Date(values.closesAt) <= new Date(values.opensAt)) {
    return "La fecha de cierre debe ser posterior a la de apertura.";
  }
  if (published) return null;

  if (!isIntegerInRange(values.durationMinutes, 1, MAX_DURATION_MINUTES)) {
    return `La duración debe ser un número de minutos entre 1 y ${MAX_DURATION_MINUTES}.`;
  }
  if (!isIntegerInRange(values.maxAttempts, 1, MAX_ATTEMPTS_LIMIT)) {
    return `Los intentos deben ser un número entre 1 y ${MAX_ATTEMPTS_LIMIT}.`;
  }
  if (values.questions.some((item) => !(Number(item.points) > 0))) {
    return "Cada pregunta debe tener un puntaje mayor que 0.";
  }
  return null;
}

interface BuildOptions {
  courseId: number | null; // se envía solo al CREAR (en la edición el curso no cambia)
  published: boolean; // en una evaluación publicada solo se envían los campos editables
}

export function buildExamPayload(values: ExamFormValues, options: BuildOptions): ExamPayload {
  const payload: ExamPayload = {
    title: values.title.trim(),
    description: values.description.trim(),
    opens_at: fromInputValue(values.opensAt),
    closes_at: fromInputValue(values.closesAt),
  };
  if (options.published) return payload;

  payload.duration_minutes = Number(values.durationMinutes);
  payload.max_attempts = Number(values.maxAttempts);
  payload.questions = values.questions.map((item) => ({
    question: item.question.id,
    points: item.points.trim(),
  }));
  if (options.courseId !== null) payload.course = options.courseId;
  return payload;
}
