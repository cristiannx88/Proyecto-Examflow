import { describe, expect, it } from "vitest";

import { makeExam } from "../../test/helpers";
import type { QuestionSummary } from "../../types";
import {
  addQuestion,
  buildExamPayload,
  emptyExamValues,
  moveQuestion,
  removeQuestion,
  setPoints,
  totalPoints,
  validateExamValues,
  valuesFromExam,
} from "./examFormLogic";
import type { ExamFormValues } from "./examFormLogic";

const q1: QuestionSummary = { id: 1, type: "multiple_choice", text: "Uno" };
const q2: QuestionSummary = { id: 2, type: "true_false", text: "Dos" };
const q3: QuestionSummary = { id: 3, type: "short_answer", text: "Tres" };

function values(overrides: Partial<ExamFormValues> = {}): ExamFormValues {
  return {
    ...emptyExamValues(),
    title: "Parcial 1",
    opensAt: "2026-03-05T10:00",
    closesAt: "2026-03-06T10:00",
    ...overrides,
  };
}

describe("lista de preguntas elegidas", () => {
  it("agrega una pregunta con 1 punto por defecto y no la duplica", () => {
    const once = addQuestion([], q1);
    expect(once).toEqual([{ question: q1, points: "1" }]);
    expect(addQuestion(once, q1)).toBe(once);
  });

  it("quita una pregunta sin modificar la lista original", () => {
    const list = addQuestion(addQuestion([], q1), q2);
    expect(removeQuestion(list, 0).map((i) => i.question.id)).toEqual([2]);
    expect(list).toHaveLength(2);
  });

  it("sube y baja preguntas, sin salirse de los extremos", () => {
    const list = [q1, q2, q3].reduce(addQuestion, [] as ReturnType<typeof addQuestion>);
    expect(moveQuestion(list, 2, -1).map((i) => i.question.id)).toEqual([1, 3, 2]);
    expect(moveQuestion(list, 0, 1).map((i) => i.question.id)).toEqual([2, 1, 3]);
    expect(moveQuestion(list, 0, -1)).toBe(list);
    expect(moveQuestion(list, 2, 1)).toBe(list);
  });

  it("cambia el puntaje de una sola pregunta y suma el total", () => {
    let list = addQuestion(addQuestion([], q1), q2);
    list = setPoints(list, 1, "2.5");
    expect(list.map((i) => i.points)).toEqual(["1", "2.5"]);
    expect(totalPoints(list)).toBe(3.5);
  });

  it("ignora puntajes que no son números al sumar", () => {
    const list = setPoints(addQuestion([], q1), 0, "abc");
    expect(totalPoints(list)).toBe(0);
  });
});

describe("validateExamValues", () => {
  it("acepta un formulario completo", () => {
    expect(validateExamValues(values(), false)).toBeNull();
  });

  it("exige un título", () => {
    expect(validateExamValues(values({ title: " " }), false)).toMatch(/título/i);
  });

  it("exige ambas fechas", () => {
    expect(validateExamValues(values({ closesAt: "" }), false)).toMatch(/fecha de apertura/i);
  });

  it("exige que el cierre sea posterior a la apertura", () => {
    const result = validateExamValues(values({ closesAt: "2026-03-05T10:00" }), false);
    expect(result).toMatch(/posterior/i);
  });

  it.each(["0", "601", "1.5", "", "abc"])("rechaza la duración %j", (duration) => {
    expect(validateExamValues(values({ durationMinutes: duration }), false)).toMatch(/duración/i);
  });

  it.each(["0", "11", "2.5", ""])("rechaza los intentos %j", (attempts) => {
    expect(validateExamValues(values({ maxAttempts: attempts }), false)).toMatch(/intentos/i);
  });

  it("rechaza puntajes en cero o negativos", () => {
    const list = setPoints(addQuestion([], q1), 0, "0");
    expect(validateExamValues(values({ questions: list }), false)).toMatch(/puntaje/i);
  });

  it("en una evaluación publicada ignora los campos bloqueados", () => {
    expect(validateExamValues(values({ durationMinutes: "0", maxAttempts: "0" }), true)).toBeNull();
  });
});

describe("buildExamPayload", () => {
  it("al crear envía todo, incluido el curso", () => {
    const list = setPoints(addQuestion(addQuestion([], q1), q2), 1, " 3 ");
    const payload = buildExamPayload(
      values({ description: " Unidad 1 ", durationMinutes: "45", maxAttempts: "2", questions: list }),
      { courseId: 7, published: false },
    );
    expect(payload).toEqual({
      course: 7,
      title: "Parcial 1",
      description: "Unidad 1",
      opens_at: new Date("2026-03-05T10:00").toISOString(),
      closes_at: new Date("2026-03-06T10:00").toISOString(),
      duration_minutes: 45,
      max_attempts: 2,
      questions: [
        { question: 1, points: "1" },
        { question: 2, points: "3" },
      ],
    });
  });

  it("al editar un borrador no envía el curso", () => {
    const payload = buildExamPayload(values(), { courseId: null, published: false });
    expect(payload.course).toBeUndefined();
    expect(payload.questions).toEqual([]);
  });

  it("en una evaluación publicada solo envía título, descripción y fechas", () => {
    const payload = buildExamPayload(values(), { courseId: null, published: true });
    expect(Object.keys(payload).sort()).toEqual(["closes_at", "description", "opens_at", "title"]);
  });
});

describe("valuesFromExam", () => {
  it("convierte la evaluación en valores del formulario y de vuelta sin perder datos", () => {
    const exam = makeExam({ duration_minutes: 90, max_attempts: 3 });
    const form = valuesFromExam(exam);
    expect(form.durationMinutes).toBe("90");
    expect(form.maxAttempts).toBe("3");
    expect(form.questions).toEqual([{ question: exam.questions[0].question, points: "2.00" }]);

    const payload = buildExamPayload(form, { courseId: null, published: false });
    expect(payload.opens_at).toBe(new Date(exam.opens_at).toISOString());
    expect(payload.closes_at).toBe(new Date(exam.closes_at).toISOString());
  });
});
