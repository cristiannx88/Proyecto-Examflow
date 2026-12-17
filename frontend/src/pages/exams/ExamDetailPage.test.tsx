import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { Route, Routes } from "react-router-dom";

import { setAccessToken } from "../../api/client";
import { ProtectedRoute } from "../../auth/routes";
import {
  jsonResponse,
  makeExam,
  makeUser,
  mockBackend,
  renderApp,
  sessionRoutes,
} from "../../test/helpers";
import { ExamDetailPage } from "./ExamDetailPage";

function routes() {
  return (
    <Routes>
      <Route element={<ProtectedRoute roles={["teacher"]} />}>
        <Route path="/courses/:courseId/exams/:examId" element={<ExamDetailPage />} />
        <Route path="/courses/:courseId/exams/:examId/edit" element={<p>Editar evaluación</p>} />
        <Route path="/courses/:courseId/exams" element={<p>Lista de evaluaciones</p>} />
      </Route>
    </Routes>
  );
}

const teacher = makeUser({ id: 10, role: "teacher" });
const URL = "/courses/1/exams/1";
const published = () => makeExam({ is_published: true, status: "open" });

beforeEach(() => setAccessToken(null));

describe("ExamDetailPage", () => {
  it("muestra los datos de la evaluación y sus preguntas", async () => {
    mockBackend({
      ...sessionRoutes(teacher),
      "GET /api/exams/1/": () => jsonResponse(makeExam()),
    });
    renderApp(routes(), URL);

    expect(await screen.findByRole("heading", { name: "Parcial 1" })).toBeInTheDocument();
    expect(screen.getByText("Borrador")).toBeInTheDocument();
    expect(screen.getByText("60 min")).toBeInTheDocument();
    expect(screen.getByText("¿Capital de Chile?")).toBeInTheDocument();
    expect(screen.getAllByText("2.00 pts").length).toBeGreaterThan(0);
  });

  it("publica una evaluación después de confirmar", async () => {
    let isPublished = false;
    mockBackend({
      ...sessionRoutes(teacher),
      "GET /api/exams/1/": () =>
        jsonResponse(
          isPublished ? published() : makeExam(),
        ),
      "POST /api/exams/1/publish/": () => {
        isPublished = true;
        return jsonResponse(published());
      },
    });
    renderApp(routes(), URL);

    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Publicar" }));
    await user.click(screen.getByRole("button", { name: "Sí, publicar" }));

    expect(await screen.findByText("Abierta")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Despublicar" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Eliminar evaluación" })).not.toBeInTheDocument();
  });

  it("muestra los motivos si no se puede publicar", async () => {
    mockBackend({
      ...sessionRoutes(teacher),
      "GET /api/exams/1/": () => jsonResponse(makeExam({ questions: [], questions_count: 0 })),
      "POST /api/exams/1/publish/": () =>
        jsonResponse(["La evaluación debe tener al menos una pregunta."], 400),
    });
    renderApp(routes(), URL);

    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Publicar" }));
    await user.click(screen.getByRole("button", { name: "Sí, publicar" }));

    expect(await screen.findByText(/al menos una pregunta/)).toBeInTheDocument();
  });

  it("despublica después de confirmar", async () => {
    let isPublished = true;
    mockBackend({
      ...sessionRoutes(teacher),
      "GET /api/exams/1/": () =>
        jsonResponse(isPublished ? published() : makeExam()),
      "POST /api/exams/1/unpublish/": () => {
        isPublished = false;
        return jsonResponse(makeExam());
      },
    });
    renderApp(routes(), URL);

    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Despublicar" }));
    await user.click(screen.getByRole("button", { name: "Sí, despublicar" }));

    expect(await screen.findByText("Borrador")).toBeInTheDocument();
  });

  it("muestra el motivo si no se puede despublicar (ya hay intentos)", async () => {
    mockBackend({
      ...sessionRoutes(teacher),
      "GET /api/exams/1/": () => jsonResponse(published()),
      "POST /api/exams/1/unpublish/": () =>
        jsonResponse(["No se puede despublicar: ya existen intentos de estudiantes."], 400),
    });
    renderApp(routes(), URL);

    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Despublicar" }));
    await user.click(screen.getByRole("button", { name: "Sí, despublicar" }));

    expect(await screen.findByText(/ya existen intentos/)).toBeInTheDocument();
  });

  it("elimina un borrador después de confirmar y vuelve a la lista", async () => {
    mockBackend({
      ...sessionRoutes(teacher),
      "GET /api/exams/1/": () => jsonResponse(makeExam()),
      "DELETE /api/exams/1/": () => new Response(null, { status: 204 }),
    });
    renderApp(routes(), URL);

    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Eliminar evaluación" }));
    await user.click(screen.getByRole("button", { name: "Sí, eliminar" }));

    expect(await screen.findByText("Lista de evaluaciones")).toBeInTheDocument();
  });

  it("el enlace Editar lleva al formulario", async () => {
    mockBackend({
      ...sessionRoutes(teacher),
      "GET /api/exams/1/": () => jsonResponse(makeExam()),
    });
    renderApp(routes(), URL);

    const user = userEvent.setup();
    await user.click(await screen.findByRole("link", { name: "Editar" }));
    expect(await screen.findByText("Editar evaluación")).toBeInTheDocument();
  });

  it("muestra el error cuando la evaluación no existe", async () => {
    mockBackend({
      ...sessionRoutes(teacher),
      "GET /api/exams/1/": () => jsonResponse({ detail: "No encontrado." }, 404),
    });
    renderApp(routes(), URL);

    expect(await screen.findByText("No encontrado.")).toBeInTheDocument();
  });
});
