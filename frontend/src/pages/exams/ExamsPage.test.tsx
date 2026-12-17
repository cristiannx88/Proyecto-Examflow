import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { Route, Routes } from "react-router-dom";

import { setAccessToken } from "../../api/client";
import { ProtectedRoute } from "../../auth/routes";
import {
  jsonResponse,
  makeCourse,
  makeExam,
  makeUser,
  mockBackend,
  page,
  renderApp,
  sessionRoutes,
} from "../../test/helpers";
import { ExamsPage } from "./ExamsPage";

function routes() {
  return (
    <Routes>
      <Route element={<ProtectedRoute roles={["teacher"]} />}>
        <Route path="/courses/:courseId/exams" element={<ExamsPage />} />
        <Route path="/courses/:courseId/exams/new" element={<p>Formulario nuevo</p>} />
        <Route path="/courses/:courseId/exams/:examId" element={<p>Detalle de la evaluación</p>} />
      </Route>
      <Route path="/" element={<p>Inicio</p>} />
    </Routes>
  );
}

const teacher = makeUser({ id: 10, role: "teacher" });

function backend(exams = [makeExam()]) {
  return mockBackend({
    ...sessionRoutes(teacher),
    "GET /api/courses/1/": () => jsonResponse(makeCourse()),
    "GET /api/exams/": () => jsonResponse(page(exams)),
  });
}

beforeEach(() => setAccessToken(null));

describe("ExamsPage", () => {
  it("lista las evaluaciones con su estado, puntaje y duración", async () => {
    backend([
      makeExam({ id: 1, title: "Parcial 1", status: "draft" }),
      makeExam({ id: 2, title: "Parcial 2", status: "open", is_published: true }),
      makeExam({ id: 3, title: "Examen final", status: "closed", is_published: true }),
    ]);
    renderApp(routes(), "/courses/1/exams");

    const list = within(await screen.findByRole("list", { name: "Evaluaciones" }));
    expect(list.getByText("Parcial 1")).toBeInTheDocument();
    expect(list.getByText("Borrador")).toBeInTheDocument();
    expect(list.getByText("Abierta")).toBeInTheDocument();
    expect(list.getByText("Cerrada")).toBeInTheDocument();
    expect(list.getAllByText(/2.00 pts · 60 min/)).toHaveLength(3);
  });

  it("pide al servidor solo las evaluaciones de este curso", async () => {
    const fetchMock = backend();
    renderApp(routes(), "/courses/1/exams");

    await screen.findByRole("list", { name: "Evaluaciones" });
    const urls = fetchMock.mock.calls.map(([url]) => url);
    expect(urls.some((url) => url.startsWith("/api/exams/?course=1"))).toBe(true);
  });

  it("muestra un mensaje cuando no hay evaluaciones", async () => {
    backend([]);
    renderApp(routes(), "/courses/1/exams");

    expect(await screen.findByText(/Todavía no hay evaluaciones/)).toBeInTheDocument();
  });

  it("tiene un enlace para crear una evaluación", async () => {
    backend();
    renderApp(routes(), "/courses/1/exams");

    const user = userEvent.setup();
    await user.click(await screen.findByRole("link", { name: "Nueva evaluación" }));
    expect(await screen.findByText("Formulario nuevo")).toBeInTheDocument();
  });

  it("cada evaluación lleva a su detalle", async () => {
    backend();
    renderApp(routes(), "/courses/1/exams");

    const user = userEvent.setup();
    await user.click(await screen.findByRole("link", { name: /Parcial 1/ }));
    expect(await screen.findByText("Detalle de la evaluación")).toBeInTheDocument();
  });

  it("un estudiante no puede entrar", async () => {
    mockBackend({ ...sessionRoutes(makeUser({ role: "student" })) });
    renderApp(routes(), "/courses/1/exams");

    expect(await screen.findByText("Inicio")).toBeInTheDocument();
  });

  it("avisa si el id del curso en la dirección no es válido", async () => {
    mockBackend({ ...sessionRoutes(teacher) });
    renderApp(routes(), "/courses/abc/exams");

    expect(await screen.findByText("Página no encontrada.")).toBeInTheDocument();
  });
});
