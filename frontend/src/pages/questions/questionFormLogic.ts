import type { Question, QuestionPayload, QuestionType } from "../../types";

// Aquí vive la lógica del formulario de preguntas SIN React: convertir entre lo que escribe
// el profesor y lo que espera el backend. Al ser funciones simples, es fácil probarlas.

export const MIN_CHOICES = 2;
export const MAX_CHOICES = 6;

export interface QuestionFormValues {
  type: QuestionType;
  text: string;
  explanation: string;
  choices: string[]; // opción múltiple: el texto de cada alternativa
  correctIndex: number; // opción múltiple: posición de la alternativa correcta
  trueFalseAnswer: boolean; // verdadero/falso: la respuesta correcta
  acceptedAnswers: string; // respuesta corta: una respuesta aceptada por línea
}

export function emptyValues(): QuestionFormValues {
  return {
    type: "multiple_choice",
    text: "",
    explanation: "",
    choices: ["", ""],
    correctIndex: 0,
    trueFalseAnswer: true,
    acceptedAnswers: "",
  };
}

// Convierte una pregunta existente en los valores iniciales del formulario de edición.
export function valuesFromQuestion(question: Question): QuestionFormValues {
  const base: QuestionFormValues = {
    ...emptyValues(),
    type: question.type,
    text: question.text,
    explanation: question.explanation,
  };
  if (question.type === "multiple_choice") {
    return {
      ...base,
      choices: question.choices.map((choice) => choice.text),
      correctIndex: Math.max(
        0,
        question.choices.findIndex((choice) => choice.is_correct),
      ),
    };
  }
  if (question.type === "true_false") {
    // El backend genera las alternativas "Verdadero" y "Falso"; la correcta es la marcada.
    const correct = question.choices.find((choice) => choice.is_correct);
    return { ...base, trueFalseAnswer: correct?.text === "Verdadero" };
  }
  return { ...base, acceptedAnswers: question.accepted_answers.join("\n") };
}

export function splitAnswers(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
}

// Revisa lo básico en el navegador, antes de molestar al servidor.
export function validateValues(values: QuestionFormValues): string | null {
  if (values.text.trim() === "") return "Escribe el enunciado de la pregunta.";
  if (values.type === "multiple_choice" && values.choices.some((c) => c.trim() === "")) {
    return "Completa todas las alternativas o quita las vacías.";
  }
  if (values.type === "short_answer" && splitAnswers(values.acceptedAnswers).length === 0) {
    return "Escribe al menos una respuesta aceptada.";
  }
  return null;
}

// Arma lo que se envía al backend. Al CREAR se envían el curso y el tipo; al EDITAR no
// (el backend no permite cambiarlos), así que `courseId` es null.
export function buildPayload(values: QuestionFormValues, courseId: number | null): QuestionPayload {
  const payload: QuestionPayload = {
    text: values.text.trim(),
    explanation: values.explanation.trim(),
  };
  if (courseId !== null) {
    payload.course = courseId;
    payload.type = values.type;
  }

  switch (values.type) {
    case "multiple_choice":
      payload.choices = values.choices.map((text, index) => ({
        text: text.trim(),
        is_correct: index === values.correctIndex,
      }));
      break;
    case "true_false":
      payload.true_false_answer = values.trueFalseAnswer;
      break;
    case "short_answer":
      payload.accepted_answers = splitAnswers(values.acceptedAnswers);
      break;
  }
  return payload;
}
