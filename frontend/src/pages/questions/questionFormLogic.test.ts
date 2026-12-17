import { describe, expect, it } from "vitest";

import { makeQuestion } from "../../test/helpers";
import {
  buildPayload,
  emptyValues,
  splitAnswers,
  validateValues,
  valuesFromQuestion,
} from "./questionFormLogic";
import type { QuestionFormValues } from "./questionFormLogic";

function values(overrides: Partial<QuestionFormValues>): QuestionFormValues {
  return { ...emptyValues(), text: "¿Pregunta?", ...overrides };
}

describe("buildPayload", () => {
  it("opción múltiple: marca como correcta solo la alternativa elegida", () => {
    const payload = buildPayload(
      values({ choices: [" Lima ", "Santiago", "Bogotá"], correctIndex: 1 }),
      4,
    );
    expect(payload).toEqual({
      course: 4,
      type: "multiple_choice",
      text: "¿Pregunta?",
      explanation: "",
      choices: [
        { text: "Lima", is_correct: false },
        { text: "Santiago", is_correct: true },
        { text: "Bogotá", is_correct: false },
      ],
    });
  });

  it("verdadero/falso: envía la respuesta correcta y no las alternativas", () => {
    const payload = buildPayload(values({ type: "true_false", trueFalseAnswer: false }), 4);
    expect(payload.true_false_answer).toBe(false);
    expect(payload.choices).toBeUndefined();
  });

  it("respuesta corta: una respuesta por línea, sin líneas vacías", () => {
    const payload = buildPayload(
      values({ type: "short_answer", acceptedAnswers: "fotosíntesis\n\n  la fotosíntesis  \n" }),
      4,
    );
    expect(payload.accepted_answers).toEqual(["fotosíntesis", "la fotosíntesis"]);
  });

  it("al editar no envía el curso ni el tipo", () => {
    const payload = buildPayload(values({ choices: ["A", "B"] }), null);
    expect(payload.course).toBeUndefined();
    expect(payload.type).toBeUndefined();
  });
});

describe("validateValues", () => {
  it("exige un enunciado", () => {
    expect(validateValues(values({ text: "   " }))).toMatch(/enunciado/i);
  });

  it("no acepta alternativas vacías", () => {
    expect(validateValues(values({ choices: ["A", " "] }))).toMatch(/alternativas/i);
  });

  it("exige al menos una respuesta aceptada en respuesta corta", () => {
    expect(validateValues(values({ type: "short_answer", acceptedAnswers: " \n " }))).toMatch(
      /respuesta aceptada/i,
    );
  });

  it("acepta un formulario completo", () => {
    expect(validateValues(values({ choices: ["A", "B"] }))).toBeNull();
  });
});

describe("valuesFromQuestion", () => {
  it("recupera la alternativa correcta de una pregunta de opción múltiple", () => {
    const result = valuesFromQuestion(
      makeQuestion({
        choices: [
          { id: 1, text: "Lima", is_correct: false },
          { id: 2, text: "Santiago", is_correct: true },
        ],
      }),
    );
    expect(result.choices).toEqual(["Lima", "Santiago"]);
    expect(result.correctIndex).toBe(1);
  });

  it("recupera la respuesta de una pregunta verdadero/falso", () => {
    const question = makeQuestion({
      type: "true_false",
      choices: [
        { id: 1, text: "Verdadero", is_correct: false },
        { id: 2, text: "Falso", is_correct: true },
      ],
    });
    expect(valuesFromQuestion(question).trueFalseAnswer).toBe(false);
  });

  it("une las respuestas aceptadas en líneas", () => {
    const question = makeQuestion({
      type: "short_answer",
      choices: [],
      accepted_answers: ["uno", "dos"],
    });
    expect(valuesFromQuestion(question).acceptedAnswers).toBe("uno\ndos");
  });
});

describe("splitAnswers", () => {
  it("ignora espacios y líneas vacías", () => {
    expect(splitAnswers(" a \n\n b ")).toEqual(["a", "b"]);
  });
});
