import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { Route, Routes } from "react-router-dom";

import { setAccessToken } from "../../api/client";
import { ProtectedRoute } from "../../auth/routes";
import {
  jsonResponse,
  makeQuestion,
  makeUser,
  mockBackend,
  renderApp,
  sessionRoutes,
} from "../../test/helpers";
import { QuestionEditPage } from "./QuestionEditPage";

function routes() {
  return (
    <Routes>
      <Route element={<ProtectedRoute roles={["teacher"]} />}>
        <Route
          path="/courses/:courseId/questions/:questionId/edit"
          element={<QuestionEditPage />}
        />
        <Route path="/courses/:courseId/questions" element={<p>Lista de preguntas</p>} />
      </Route>
    </Routes>
  );
}

const teacher = makeUser({ id: 10, role: "teacher" });
const EDIT_URL = "/courses/1/questions/1/edit";

beforeEach(() => setAccessToken(null));

describe("QuestionEditPage", () => {
  it("muestra el formulario con los datos de la pregunta", async () => {
    mockBackend({
      ...sessionRoutes(teacher),
      "GET /api/questions/1/": () => jsonResponse(makeQuestion()),
    });
    renderApp(routes(), EDIT_URL);

    expect(await screen.findByLabelText("Enunciado")).toHaveValue("¿Cuál es la capital de Chile?");
    expect(screen.getByRole("button", { name: "Guardar cambios" })).toBeInTheDocument();
  });

  it("una pregunta bloqueada solo se puede archivar", async () => {
    mockBackend({
      ...sessionRoutes(teacher),
      "GET /api/questions/1/": () => jsonResponse(makeQuestion({ is_locked: true })),
    });
    renderApp(routes(), EDIT_URL);

    expect(await screen.findByText(/forma parte de una evaluación publicada/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Guardar cambios" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Eliminar pregunta" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Archivar pregunta" })).toBeInTheDocument();
  });

  it("archiva la pregunta después de confirmar", async () => {
    let archived = false;
    let sentBody: unknown = null;
    mockBackend({
      ...sessionRoutes(teacher),
      "GET /api/questions/1/": () => jsonResponse(makeQuestion({ is_archived: archived })),
      "PATCH /api/questions/1/": (init) => {
        sentBody = JSON.parse(init.body as string);
        archived = true;
        return jsonResponse(makeQuestion({ is_archived: true }));
      },
    });
    renderApp(routes(), EDIT_URL);

    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Archivar pregunta" }));
    await user.click(screen.getByRole("button", { name: "Sí, archivar" }));

    expect(await screen.findByRole("button", { name: "Reactivar pregunta" })).toBeInTheDocument();
    expect(sentBody).toEqual({ is_archived: true });
  });

  it("elimina la pregunta después de confirmar y vuelve a la lista", async () => {
    mockBackend({
      ...sessionRoutes(teacher),
      "GET /api/questions/1/": () => jsonResponse(makeQuestion()),
      "DELETE /api/questions/1/": () => new Response(null, { status: 204 }),
    });
    renderApp(routes(), EDIT_URL);

    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Eliminar pregunta" }));
    await user.click(screen.getByRole("button", { name: "Sí, eliminar" }));

    expect(await screen.findByText("Lista de preguntas")).toBeInTheDocument();
  });

  it("muestra el motivo si la pregunta no se puede eliminar", async () => {
    mockBackend({
      ...sessionRoutes(teacher),
      "GET /api/questions/1/": () => jsonResponse(makeQuestion()),
      "DELETE /api/questions/1/": () =>
        jsonResponse(
          ["La pregunta se usa en una evaluación: archívala en lugar de eliminarla."],
          400,
        ),
    });
    renderApp(routes(), EDIT_URL);

    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Eliminar pregunta" }));
    await user.click(screen.getByRole("button", { name: "Sí, eliminar" }));

    expect(await screen.findByText(/La pregunta se usa en una evaluación/)).toBeInTheDocument();
  });

  it("muestra el error cuando la pregunta no existe", async () => {
    mockBackend({
      ...sessionRoutes(teacher),
      "GET /api/questions/1/": () => jsonResponse({ detail: "No encontrado." }, 404),
    });
    renderApp(routes(), EDIT_URL);

    expect(await screen.findByText("No encontrado.")).toBeInTheDocument();
  });
});
