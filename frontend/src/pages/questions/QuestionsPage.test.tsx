import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { Route, Routes } from "react-router-dom";

import { setAccessToken } from "../../api/client";
import { ProtectedRoute } from "../../auth/routes";
import {
  jsonResponse,
  makeCourse,
  makeQuestion,
  makeUser,
  mockBackend,
  page,
  renderApp,
  sessionRoutes,
} from "../../test/helpers";
import { QuestionsPage } from "./QuestionsPage";

function routes() {
  return (
    <Routes>
      <Route element={<ProtectedRoute roles={["teacher"]} />}>
        <Route path="/courses/:courseId/questions" element={<QuestionsPage />} />
        <Route path="/courses/:courseId/questions/new" element={<p>Formulario nuevo</p>} />
        <Route
          path="/courses/:courseId/questions/:questionId/edit"
          element={<p>Editar pregunta</p>}
        />
      </Route>
      <Route path="/" element={<p>Inicio</p>} />
    </Routes>
  );
}

const teacher = makeUser({ id: 10, role: "teacher" });

function backend(questions = [makeQuestion()]) {
  return mockBackend({
    ...sessionRoutes(teacher),
    "GET /api/courses/1/": () => jsonResponse(makeCourse()),
    "GET /api/questions/": () => jsonResponse(page(questions)),
  });
}

function questionRequests(fetchMock: ReturnType<typeof backend>): string[] {
  return fetchMock.mock.calls.map(([url]) => url).filter((url) => url.startsWith("/api/questions/"));
}

beforeEach(() => setAccessToken(null));

describe("QuestionsPage", () => {
  it("lista las preguntas con su tipo y sus marcas", async () => {
    backend([
      makeQuestion({ id: 1, text: "¿Capital de Chile?" }),
      makeQuestion({
        id: 2,
        type: "true_false",
        text: "El agua hierve a 100 °C.",
        is_archived: true,
      }),
      makeQuestion({
        id: 3,
        type: "short_answer",
        text: "¿Qué es la fotosíntesis?",
        is_locked: true,
      }),
    ]);
    renderApp(routes(), "/courses/1/questions");

    const list = within(await screen.findByRole("list", { name: "Preguntas" }));
    expect(list.getByText("¿Capital de Chile?")).toBeInTheDocument();
    expect(list.getByText("Opción múltiple")).toBeInTheDocument();
    expect(list.getByText("Verdadero/Falso")).toBeInTheDocument();
    expect(list.getByText("Respuesta corta")).toBeInTheDocument();
    expect(list.getByText("Archivada")).toBeInTheDocument();
    expect(list.getByText("En evaluación publicada")).toBeInTheDocument();
  });

  it("por defecto pide solo las preguntas activas del curso", async () => {
    const fetchMock = backend();
    renderApp(routes(), "/courses/1/questions");

    await screen.findByRole("list", { name: "Preguntas" });
    const [first] = questionRequests(fetchMock);
    expect(first).toContain("course=1");
    expect(first).toContain("is_archived=false");
  });

  it("pide al servidor las preguntas del tipo elegido", async () => {
    const fetchMock = backend();
    renderApp(routes(), "/courses/1/questions");

    const user = userEvent.setup();
    await user.selectOptions(await screen.findByLabelText("Tipo"), "true_false");

    await waitFor(() =>
      expect(questionRequests(fetchMock).some((url) => url.includes("type=true_false"))).toBe(true),
    );
  });

  it("incluye archivadas al elegir 'Todas'", async () => {
    const fetchMock = backend();
    renderApp(routes(), "/courses/1/questions");

    const user = userEvent.setup();
    await user.selectOptions(await screen.findByLabelText("Estado"), "all");

    await waitFor(() => {
      const last = questionRequests(fetchMock).at(-1) ?? "";
      expect(last).not.toContain("is_archived");
    });
  });

  it("busca por texto al enviar el buscador", async () => {
    const fetchMock = backend();
    renderApp(routes(), "/courses/1/questions");

    const user = userEvent.setup();
    await user.type(await screen.findByLabelText("Buscar en el enunciado"), "células");
    await user.click(screen.getByRole("button", { name: "Buscar" }));

    await waitFor(() =>
      expect(
        questionRequests(fetchMock).some((url) => decodeURIComponent(url).includes("q=células")),
      ).toBe(true),
    );
  });

  it("muestra un mensaje cuando no hay preguntas", async () => {
    backend([]);
    renderApp(routes(), "/courses/1/questions");

    expect(await screen.findByText(/No hay preguntas que coincidan/)).toBeInTheDocument();
  });

  it("tiene un enlace para crear una pregunta nueva", async () => {
    backend();
    renderApp(routes(), "/courses/1/questions");

    const user = userEvent.setup();
    await user.click(await screen.findByRole("link", { name: "Nueva pregunta" }));
    expect(await screen.findByText("Formulario nuevo")).toBeInTheDocument();
  });

  it("un estudiante no puede entrar al banco de preguntas", async () => {
    mockBackend({ ...sessionRoutes(makeUser({ role: "student" })) });
    renderApp(routes(), "/courses/1/questions");

    expect(await screen.findByText("Inicio")).toBeInTheDocument();
  });

  it("avisa si el id del curso en la dirección no es válido", async () => {
    mockBackend({ ...sessionRoutes(teacher) });
    renderApp(routes(), "/courses/abc/questions");

    expect(await screen.findByText("Página no encontrada.")).toBeInTheDocument();
  });
});
