import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { Route, Routes } from "react-router-dom";

import { setAccessToken } from "../../api/client";
import {
  jsonResponse,
  makeExam,
  makeQuestion,
  makeUser,
  mockBackend,
  page,
  renderApp,
  sessionRoutes,
} from "../../test/helpers";
import type { Exam } from "../../types";
import { ExamForm } from "./ExamForm";

const teacher = makeUser({ id: 10, role: "teacher" });

function routes(exam?: Exam) {
  return (
    <Routes>
      <Route path="/form" element={<ExamForm courseId={1} exam={exam} />} />
      <Route path="/courses/1/exams/:examId" element={<p>Detalle de la evaluación</p>} />
    </Routes>
  );
}

function bank() {
  return {
    "GET /api/questions/": () =>
      jsonResponse(
        page([
          makeQuestion({ id: 5, text: "¿Capital de Chile?" }),
          makeQuestion({ id: 6, type: "true_false", text: "El agua hierve a 100 °C." }),
        ]),
      ),
  };
}

function setDates(opens: string, closes: string) {
  // Los campos de fecha se llenan con fireEvent: escribir fechas letra a letra no es fiable.
  fireEvent.change(screen.getByLabelText("Apertura"), { target: { value: opens } });
  fireEvent.change(screen.getByLabelText("Cierre"), { target: { value: closes } });
}

beforeEach(() => setAccessToken(null));

describe("ExamForm (crear)", () => {
  it("crea una evaluación con preguntas del banco y navega a su detalle", async () => {
    let sentBody: unknown = null;
    mockBackend({
      ...sessionRoutes(teacher),
      ...bank(),
      "POST /api/exams/": (init) => {
        sentBody = JSON.parse(init.body as string);
        return jsonResponse(makeExam({ id: 9 }), 201);
      },
    });
    renderApp(routes(), "/form");

    const user = userEvent.setup();
    await user.type(await screen.findByLabelText("Título"), "Parcial 1");
    setDates("2026-03-05T14:30", "2026-03-06T14:30");
    await user.click(await screen.findByRole("button", { name: "Agregar: ¿Capital de Chile?" }));

    const points = screen.getByLabelText("Puntaje de la pregunta 1");
    await user.clear(points);
    await user.type(points, "3");
    await user.click(screen.getByRole("button", { name: "Crear evaluación" }));

    expect(await screen.findByText("Detalle de la evaluación")).toBeInTheDocument();
    expect(sentBody).toEqual({
      course: 1,
      title: "Parcial 1",
      description: "",
      opens_at: new Date("2026-03-05T14:30").toISOString(),
      closes_at: new Date("2026-03-06T14:30").toISOString(),
      duration_minutes: 60,
      max_attempts: 1,
      questions: [{ question: 5, points: "3" }],
    });
  });

  it("una pregunta agregada sale del banco y se puede quitar", async () => {
    mockBackend({ ...sessionRoutes(teacher), ...bank() });
    renderApp(routes(), "/form");

    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Agregar: ¿Capital de Chile?" }));

    // Ya está elegida: deja de ofrecerse en el banco.
    expect(
      screen.queryByRole("button", { name: "Agregar: ¿Capital de Chile?" }),
    ).not.toBeInTheDocument();
    expect(screen.getByLabelText("Puntaje de la pregunta 1")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Quitar pregunta 1" }));
    expect(
      await screen.findByRole("button", { name: "Agregar: ¿Capital de Chile?" }),
    ).toBeInTheDocument();
  });

  it("permite subir y bajar preguntas para cambiar su orden", async () => {
    let sentBody: { questions: { question: number }[] } | null = null;
    mockBackend({
      ...sessionRoutes(teacher),
      ...bank(),
      "POST /api/exams/": (init) => {
        sentBody = JSON.parse(init.body as string);
        return jsonResponse(makeExam({ id: 9 }), 201);
      },
    });
    renderApp(routes(), "/form");

    const user = userEvent.setup();
    await user.type(await screen.findByLabelText("Título"), "Parcial");
    setDates("2026-03-05T14:30", "2026-03-06T14:30");
    await user.click(await screen.findByRole("button", { name: "Agregar: ¿Capital de Chile?" }));
    await user.click(screen.getByRole("button", { name: "Agregar: El agua hierve a 100 °C." }));
    await user.click(screen.getByRole("button", { name: "Subir pregunta 2" }));
    await user.click(screen.getByRole("button", { name: "Crear evaluación" }));

    await screen.findByText("Detalle de la evaluación");
    expect(sentBody!.questions.map((item) => item.question)).toEqual([6, 5]);
  });

  it("avisa si el cierre es anterior a la apertura, sin llamar al servidor", async () => {
    const fetchMock = mockBackend({ ...sessionRoutes(teacher), ...bank() });
    renderApp(routes(), "/form");

    const user = userEvent.setup();
    await user.type(await screen.findByLabelText("Título"), "Parcial");
    setDates("2026-03-06T14:30", "2026-03-05T14:30");
    await user.click(screen.getByRole("button", { name: "Crear evaluación" }));

    expect(await screen.findByText(/cierre debe ser posterior/)).toBeInTheDocument();
    const creations = fetchMock.mock.calls.filter(
      ([url, init]) => url === "/api/exams/" && init?.method === "POST",
    );
    expect(creations).toHaveLength(0);
  });

  it("avisa si la duración no es válida", async () => {
    mockBackend({ ...sessionRoutes(teacher), ...bank() });
    renderApp(routes(), "/form");

    const user = userEvent.setup();
    await user.type(await screen.findByLabelText("Título"), "Parcial");
    setDates("2026-03-05T14:30", "2026-03-06T14:30");
    const duration = screen.getByLabelText("Duración (minutos)");
    await user.clear(duration);
    await user.type(duration, "0");
    await user.click(screen.getByRole("button", { name: "Crear evaluación" }));

    expect(await screen.findByText(/La duración debe ser/)).toBeInTheDocument();
  });

  it("muestra el error de un campo que devuelve el servidor", async () => {
    mockBackend({
      ...sessionRoutes(teacher),
      ...bank(),
      "POST /api/exams/": () =>
        jsonResponse({ questions: ["La pregunta 5 está archivada."] }, 400),
    });
    renderApp(routes(), "/form");

    const user = userEvent.setup();
    await user.type(await screen.findByLabelText("Título"), "Parcial");
    setDates("2026-03-05T14:30", "2026-03-06T14:30");
    await user.click(screen.getByRole("button", { name: "Crear evaluación" }));

    expect(await screen.findByText("La pregunta 5 está archivada.")).toBeInTheDocument();
  });
});

describe("ExamForm (editar)", () => {
  it("un borrador carga sus datos y guarda todo sin enviar el curso", async () => {
    let sentBody: Record<string, unknown> | null = null;
    mockBackend({
      ...sessionRoutes(teacher),
      ...bank(),
      "PATCH /api/exams/1/": (init) => {
        sentBody = JSON.parse(init.body as string);
        return jsonResponse(makeExam());
      },
    });
    renderApp(routes(makeExam()), "/form");

    expect(await screen.findByLabelText("Título")).toHaveValue("Parcial 1");
    expect(screen.getByLabelText("Duración (minutos)")).toBeEnabled();

    const user = userEvent.setup();
    const title = screen.getByLabelText("Título");
    await user.clear(title);
    await user.type(title, "Parcial final");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

    await screen.findByText("Detalle de la evaluación");
    expect(sentBody).toMatchObject({
      title: "Parcial final",
      duration_minutes: 60,
      max_attempts: 1,
      questions: [{ question: 1, points: "2.00" }],
    });
    expect(sentBody).not.toHaveProperty("course");
  });

  it("una evaluación publicada bloquea duración, intentos y preguntas", async () => {
    let sentBody: Record<string, unknown> | null = null;
    mockBackend({
      ...sessionRoutes(teacher),
      "PATCH /api/exams/1/": (init) => {
        sentBody = JSON.parse(init.body as string);
        return jsonResponse(makeExam({ is_published: true, status: "open" }));
      },
    });
    const published = makeExam({ is_published: true, status: "open" });
    renderApp(routes(published), "/form");

    expect(await screen.findByText(/Esta evaluación está publicada/)).toBeInTheDocument();
    expect(screen.getByLabelText("Duración (minutos)")).toBeDisabled();
    expect(screen.getByLabelText("Intentos máximos")).toBeDisabled();
    expect(screen.queryByRole("button", { name: /^Agregar:/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Puntaje de la pregunta 1")).not.toBeInTheDocument();

    const user = userEvent.setup();
    const title = screen.getByLabelText("Título");
    await user.clear(title);
    await user.type(title, "Nuevo título");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

    await screen.findByText("Detalle de la evaluación");
    expect(Object.keys(sentBody!).sort()).toEqual([
      "closes_at",
      "description",
      "opens_at",
      "title",
    ]);
  });
});
