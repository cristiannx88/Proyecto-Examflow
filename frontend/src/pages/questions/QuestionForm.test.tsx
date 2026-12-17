import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { Route, Routes } from "react-router-dom";

import { setAccessToken } from "../../api/client";
import {
  jsonResponse,
  makeQuestion,
  makeUser,
  mockBackend,
  renderApp,
  sessionRoutes,
} from "../../test/helpers";
import type { Question } from "../../types";
import { QuestionForm } from "./QuestionForm";

const teacher = makeUser({ id: 10, role: "teacher" });

function routes(question?: Question) {
  return (
    <Routes>
      <Route path="/form" element={<QuestionForm courseId={1} question={question} />} />
      <Route path="/courses/1/questions" element={<p>Lista de preguntas</p>} />
    </Routes>
  );
}

beforeEach(() => setAccessToken(null));

describe("QuestionForm (crear)", () => {
  it("crea una pregunta de opción múltiple", async () => {
    let sentBody: unknown = null;
    mockBackend({
      ...sessionRoutes(teacher),
      "POST /api/questions/": (init) => {
        sentBody = JSON.parse(init.body as string);
        return jsonResponse(makeQuestion(), 201);
      },
    });
    renderApp(routes(), "/form");

    const user = userEvent.setup();
    await user.type(await screen.findByLabelText("Enunciado"), "¿Capital de Chile?");
    await user.type(screen.getByLabelText("Alternativa 1"), "Santiago");
    await user.type(screen.getByLabelText("Alternativa 2"), "Lima");
    await user.click(screen.getByRole("button", { name: "Crear pregunta" }));

    expect(await screen.findByText("Lista de preguntas")).toBeInTheDocument();
    expect(sentBody).toEqual({
      course: 1,
      type: "multiple_choice",
      text: "¿Capital de Chile?",
      explanation: "",
      choices: [
        { text: "Santiago", is_correct: true },
        { text: "Lima", is_correct: false },
      ],
    });
  });

  it("permite elegir otra alternativa como correcta y agregar nuevas", async () => {
    let sentBody: { choices: { text: string; is_correct: boolean }[] } | null = null;
    mockBackend({
      ...sessionRoutes(teacher),
      "POST /api/questions/": (init) => {
        sentBody = JSON.parse(init.body as string);
        return jsonResponse(makeQuestion(), 201);
      },
    });
    renderApp(routes(), "/form");

    const user = userEvent.setup();
    await user.type(await screen.findByLabelText("Enunciado"), "Pregunta");
    await user.type(screen.getByLabelText("Alternativa 1"), "A");
    await user.type(screen.getByLabelText("Alternativa 2"), "B");
    await user.click(screen.getByRole("button", { name: "Agregar alternativa" }));
    await user.type(screen.getByLabelText("Alternativa 3"), "C");
    await user.click(screen.getByLabelText("Alternativa 3 es la correcta"));
    await user.click(screen.getByRole("button", { name: "Crear pregunta" }));

    await screen.findByText("Lista de preguntas");
    expect(sentBody!.choices.map((choice) => choice.is_correct)).toEqual([false, false, true]);
  });

  it("no deja quitar alternativas por debajo del mínimo (2)", async () => {
    mockBackend({ ...sessionRoutes(teacher) });
    renderApp(routes(), "/form");

    await screen.findByLabelText("Enunciado");
    expect(screen.getByRole("button", { name: "Quitar alternativa 1" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Quitar alternativa 2" })).toBeDisabled();
  });

  it("avisa de una alternativa vacía sin llamar al servidor", async () => {
    const fetchMock = mockBackend({ ...sessionRoutes(teacher) });
    renderApp(routes(), "/form");

    const user = userEvent.setup();
    await user.type(await screen.findByLabelText("Enunciado"), "Pregunta");
    await user.type(screen.getByLabelText("Alternativa 1"), "Solo una");
    await user.click(screen.getByRole("button", { name: "Crear pregunta" }));

    expect(await screen.findByText(/Completa todas las alternativas/)).toBeInTheDocument();
    const creations = fetchMock.mock.calls.filter(
      ([url, init]) => url === "/api/questions/" && init?.method === "POST",
    );
    expect(creations).toHaveLength(0);
  });

  it("crea una pregunta de verdadero/falso", async () => {
    let sentBody: unknown = null;
    mockBackend({
      ...sessionRoutes(teacher),
      "POST /api/questions/": (init) => {
        sentBody = JSON.parse(init.body as string);
        return jsonResponse(makeQuestion({ type: "true_false" }), 201);
      },
    });
    renderApp(routes(), "/form");

    const user = userEvent.setup();
    await user.selectOptions(await screen.findByLabelText("Tipo de pregunta"), "true_false");
    await user.type(screen.getByLabelText("Enunciado"), "El agua hierve a 100 °C.");
    await user.click(screen.getByLabelText("Falso"));
    await user.click(screen.getByRole("button", { name: "Crear pregunta" }));

    await screen.findByText("Lista de preguntas");
    expect(sentBody).toEqual({
      course: 1,
      type: "true_false",
      text: "El agua hierve a 100 °C.",
      explanation: "",
      true_false_answer: false,
    });
  });

  it("crea una pregunta de respuesta corta con varias respuestas aceptadas", async () => {
    let sentBody: unknown = null;
    mockBackend({
      ...sessionRoutes(teacher),
      "POST /api/questions/": (init) => {
        sentBody = JSON.parse(init.body as string);
        return jsonResponse(makeQuestion({ type: "short_answer" }), 201);
      },
    });
    renderApp(routes(), "/form");

    const user = userEvent.setup();
    await user.selectOptions(await screen.findByLabelText("Tipo de pregunta"), "short_answer");
    await user.type(screen.getByLabelText("Enunciado"), "¿Cómo se llama el proceso?");
    await user.type(
      screen.getByLabelText("Respuestas aceptadas (una por línea)"),
      "fotosíntesis{Enter}la fotosintesis",
    );
    await user.click(screen.getByRole("button", { name: "Crear pregunta" }));

    await screen.findByText("Lista de preguntas");
    expect(sentBody).toEqual({
      course: 1,
      type: "short_answer",
      text: "¿Cómo se llama el proceso?",
      explanation: "",
      accepted_answers: ["fotosíntesis", "la fotosintesis"],
    });
  });

  it("muestra el error de las alternativas que devuelve el servidor", async () => {
    mockBackend({
      ...sessionRoutes(teacher),
      "POST /api/questions/": () =>
        jsonResponse({ choices: ["Debe haber exactamente una alternativa correcta."] }, 400),
    });
    renderApp(routes(), "/form");

    const user = userEvent.setup();
    await user.type(await screen.findByLabelText("Enunciado"), "Pregunta");
    await user.type(screen.getByLabelText("Alternativa 1"), "A");
    await user.type(screen.getByLabelText("Alternativa 2"), "B");
    await user.click(screen.getByRole("button", { name: "Crear pregunta" }));

    expect(
      await screen.findByText("Debe haber exactamente una alternativa correcta."),
    ).toBeInTheDocument();
  });
});

describe("QuestionForm (editar)", () => {
  it("carga los valores de la pregunta y no permite cambiar el tipo", async () => {
    mockBackend({ ...sessionRoutes(teacher) });
    renderApp(routes(makeQuestion()), "/form");

    expect(await screen.findByLabelText("Enunciado")).toHaveValue("¿Cuál es la capital de Chile?");
    expect(screen.getByLabelText("Alternativa 1")).toHaveValue("Santiago");
    expect(screen.getByLabelText("Alternativa 1 es la correcta")).toBeChecked();
    expect(screen.getByLabelText("Tipo de pregunta")).toBeDisabled();
  });

  it("guarda los cambios sin enviar el curso ni el tipo", async () => {
    let sentBody: unknown = null;
    mockBackend({
      ...sessionRoutes(teacher),
      "PATCH /api/questions/1/": (init) => {
        sentBody = JSON.parse(init.body as string);
        return jsonResponse(makeQuestion());
      },
    });
    renderApp(routes(makeQuestion()), "/form");

    const user = userEvent.setup();
    const text = await screen.findByLabelText("Enunciado");
    await user.clear(text);
    await user.type(text, "¿Capital de Perú?");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

    await screen.findByText("Lista de preguntas");
    expect(sentBody).toEqual({
      text: "¿Capital de Perú?",
      explanation: "",
      choices: [
        { text: "Santiago", is_correct: true },
        { text: "Lima", is_correct: false },
      ],
    });
  });
});
