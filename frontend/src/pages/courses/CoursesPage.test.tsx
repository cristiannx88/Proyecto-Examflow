import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { Route, Routes } from "react-router-dom";

import { setAccessToken } from "../../api/client";
import { ProtectedRoute } from "../../auth/routes";
import {
  jsonResponse,
  makeCourse,
  makeUser,
  mockBackend,
  page,
  renderApp,
  sessionRoutes,
} from "../../test/helpers";
import { CoursesPage } from "./CoursesPage";

function routes() {
  return (
    <Routes>
      <Route element={<ProtectedRoute />}>
        <Route path="/courses" element={<CoursesPage />} />
        <Route path="/courses/:courseId" element={<p>Detalle del curso</p>} />
      </Route>
    </Routes>
  );
}

const teacher = makeUser({ id: 10, role: "teacher" });
const student = makeUser({ id: 20, role: "student" });

beforeEach(() => setAccessToken(null));

describe("CoursesPage (profesor)", () => {
  it("lista sus cursos y marca los archivados", async () => {
    mockBackend({
      ...sessionRoutes(teacher),
      "GET /api/courses/": () =>
        jsonResponse(
          page([
            makeCourse({ id: 1, name: "Algoritmos", students_count: 3 }),
            makeCourse({ id: 2, name: "Redes", is_archived: true }),
          ]),
        ),
    });
    renderApp(routes(), "/courses");

    expect(await screen.findByText("Algoritmos")).toBeInTheDocument();
    expect(screen.getByText("Redes")).toBeInTheDocument();
    expect(screen.getByText("Archivado")).toBeInTheDocument();
    expect(screen.getByText(/3 estudiantes/)).toBeInTheDocument();
  });

  it("muestra un mensaje si todavía no tiene cursos", async () => {
    mockBackend({ ...sessionRoutes(teacher), "GET /api/courses/": () => jsonResponse(page([])) });
    renderApp(routes(), "/courses");

    expect(await screen.findByText("Todavía no has creado ningún curso.")).toBeInTheDocument();
  });

  it("crea un curso y navega a su detalle", async () => {
    let sentBody: unknown = null;
    mockBackend({
      ...sessionRoutes(teacher),
      "GET /api/courses/": () => jsonResponse(page([])),
      "POST /api/courses/": (init) => {
        sentBody = JSON.parse(init.body as string);
        return jsonResponse(makeCourse({ id: 7, name: "Bases de datos" }), 201);
      },
    });
    renderApp(routes(), "/courses");

    const user = userEvent.setup();
    await user.type(await screen.findByLabelText("Nombre del curso"), "Bases de datos");
    await user.click(screen.getByRole("button", { name: "Crear curso" }));

    expect(await screen.findByText("Detalle del curso")).toBeInTheDocument();
    expect(sentBody).toEqual({ name: "Bases de datos", description: "" });
  });

  it("no muestra el formulario de inscripción", async () => {
    mockBackend({ ...sessionRoutes(teacher), "GET /api/courses/": () => jsonResponse(page([])) });
    renderApp(routes(), "/courses");

    await screen.findByLabelText("Nombre del curso");
    expect(screen.queryByLabelText("Código de invitación")).not.toBeInTheDocument();
  });
});

describe("CoursesPage (estudiante)", () => {
  it("lista los cursos en los que está inscrito, sin datos del profesor", async () => {
    mockBackend({
      ...sessionRoutes(student),
      "GET /api/courses/": () =>
        jsonResponse(
          page([
            makeCourse({ name: "Algoritmos", invite_code: undefined, students_count: undefined }),
          ]),
        ),
    });
    renderApp(routes(), "/courses");

    expect(await screen.findByText("Algoritmos")).toBeInTheDocument();
    expect(screen.queryByLabelText("Nombre del curso")).not.toBeInTheDocument();
    expect(screen.queryByText(/estudiantes/)).not.toBeInTheDocument();
  });

  it("muestra el error cuando el código es inválido", async () => {
    mockBackend({
      ...sessionRoutes(student),
      "GET /api/courses/": () => jsonResponse(page([])),
      "POST /api/enrollments/join/": () =>
        jsonResponse({ code: ["Código de invitación inválido."] }, 400),
    });
    renderApp(routes(), "/courses");

    const user = userEvent.setup();
    await user.type(await screen.findByLabelText("Código de invitación"), "malo");
    await user.click(screen.getByRole("button", { name: "Unirme" }));

    expect(await screen.findByText("Código de invitación inválido.")).toBeInTheDocument();
  });

  it("se inscribe con un código válido (en mayúsculas) y navega al curso", async () => {
    let sentBody: unknown = null;
    mockBackend({
      ...sessionRoutes(student),
      "GET /api/courses/": () => jsonResponse(page([])),
      "POST /api/enrollments/join/": (init) => {
        sentBody = JSON.parse(init.body as string);
        return jsonResponse(makeCourse({ id: 3, invite_code: undefined }), 201);
      },
    });
    renderApp(routes(), "/courses");

    const user = userEvent.setup();
    await user.type(await screen.findByLabelText("Código de invitación"), "abcd2345");
    await user.click(screen.getByRole("button", { name: "Unirme" }));

    expect(await screen.findByText("Detalle del curso")).toBeInTheDocument();
    expect(sentBody).toEqual({ code: "ABCD2345" });
  });
});
