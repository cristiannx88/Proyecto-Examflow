import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { Route, Routes } from "react-router-dom";

import { setAccessToken } from "../../api/client";
import { ProtectedRoute } from "../../auth/routes";
import {
  jsonResponse,
  makeCourse,
  makeEnrollment,
  makeUser,
  mockBackend,
  renderApp,
  sessionRoutes,
} from "../../test/helpers";
import { CourseDetailPage } from "./CourseDetailPage";

function routes() {
  return (
    <Routes>
      <Route element={<ProtectedRoute />}>
        <Route path="/courses/:courseId" element={<CourseDetailPage />} />
        <Route path="/courses" element={<p>Lista de cursos</p>} />
      </Route>
    </Routes>
  );
}

const teacher = makeUser({ id: 10, role: "teacher" });
const student = makeUser({ id: 20, role: "student" });
const noContent = () => new Response(null, { status: 204 });

beforeEach(() => setAccessToken(null));

describe("CourseDetailPage (profesor dueño)", () => {
  it("muestra el curso, su código de invitación y los estudiantes", async () => {
    mockBackend({
      ...sessionRoutes(teacher),
      "GET /api/courses/1/": () => jsonResponse(makeCourse()),
      "GET /api/courses/1/students/": () => jsonResponse([makeEnrollment()]),
    });
    renderApp(routes(), "/courses/1");

    expect(await screen.findByRole("heading", { name: "Algoritmos" })).toBeInTheDocument();
    expect(screen.getByText("ABCD2345")).toBeInTheDocument();
    expect(await screen.findByText("beto@example.com")).toBeInTheDocument();
    expect(screen.getByText("Araya")).toBeInTheDocument();
  });

  it("genera un código nuevo solo después de confirmar", async () => {
    let code = "ABCD2345";
    let regenerateCalls = 0;
    mockBackend({
      ...sessionRoutes(teacher),
      "GET /api/courses/1/": () => jsonResponse(makeCourse({ invite_code: code })),
      "GET /api/courses/1/students/": () => jsonResponse([]),
      "POST /api/courses/1/regenerate-code/": () => {
        regenerateCalls += 1;
        code = "ZZZZ9999";
        return jsonResponse(makeCourse({ invite_code: code }));
      },
    });
    renderApp(routes(), "/courses/1");

    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Generar nuevo código" }));
    expect(regenerateCalls).toBe(0); // todavía no: falta confirmar

    await user.click(screen.getByRole("button", { name: "Confirmar" }));
    expect(await screen.findByText("ZZZZ9999")).toBeInTheDocument();
    expect(regenerateCalls).toBe(1);
  });

  it("quita a un estudiante después de confirmar", async () => {
    let enrollments = [makeEnrollment()];
    mockBackend({
      ...sessionRoutes(teacher),
      "GET /api/courses/1/": () => jsonResponse(makeCourse()),
      "GET /api/courses/1/students/": () => jsonResponse(enrollments),
      "DELETE /api/courses/1/students/5/": () => {
        enrollments = [];
        return noContent();
      },
    });
    renderApp(routes(), "/courses/1");

    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Quitar" }));
    await user.click(screen.getByRole("button", { name: "Confirmar" }));

    expect(await screen.findByText(/Aún no hay estudiantes inscritos/)).toBeInTheDocument();
  });

  it("archiva el curso después de confirmar", async () => {
    let archived = false;
    let sentBody: unknown = null;
    mockBackend({
      ...sessionRoutes(teacher),
      "GET /api/courses/1/": () => jsonResponse(makeCourse({ is_archived: archived })),
      "GET /api/courses/1/students/": () => jsonResponse([]),
      "PATCH /api/courses/1/": (init) => {
        sentBody = JSON.parse(init.body as string);
        archived = true;
        return jsonResponse(makeCourse({ is_archived: true }));
      },
    });
    renderApp(routes(), "/courses/1");

    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Archivar curso" }));
    await user.click(screen.getByRole("button", { name: "Sí, archivar" }));

    expect(await screen.findByRole("button", { name: "Reactivar curso" })).toBeInTheDocument();
    expect(sentBody).toEqual({ is_archived: true });
  });

  it("edita el nombre del curso", async () => {
    let name = "Algoritmos";
    mockBackend({
      ...sessionRoutes(teacher),
      "GET /api/courses/1/": () => jsonResponse(makeCourse({ name })),
      "GET /api/courses/1/students/": () => jsonResponse([]),
      "PATCH /api/courses/1/": (init) => {
        name = (JSON.parse(init.body as string) as { name: string }).name;
        return jsonResponse(makeCourse({ name }));
      },
    });
    renderApp(routes(), "/courses/1");

    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Editar" }));
    const field = screen.getByLabelText("Nombre del curso");
    await user.clear(field);
    await user.type(field, "Estructuras de datos");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(
      await screen.findByRole("heading", { name: "Estructuras de datos" }),
    ).toBeInTheDocument();
  });
});

describe("CourseDetailPage (otros usuarios)", () => {
  it("el estudiante no ve el código ni la lista de estudiantes", async () => {
    const fetchMock = mockBackend({
      ...sessionRoutes(student),
      "GET /api/courses/1/": () =>
        jsonResponse(makeCourse({ invite_code: undefined, students_count: undefined })),
    });
    renderApp(routes(), "/courses/1");

    expect(await screen.findByRole("heading", { name: "Algoritmos" })).toBeInTheDocument();
    expect(screen.queryByText("ABCD2345")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Generar nuevo código" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Editar" })).not.toBeInTheDocument();

    const askedForStudents = fetchMock.mock.calls.some(([url]) => url.includes("/students/"));
    expect(askedForStudents).toBe(false);
  });

  it("el administrador ve la lista de estudiantes pero no puede modificarla", async () => {
    const admin = makeUser({ id: 1, role: "admin" });
    mockBackend({
      ...sessionRoutes(admin),
      "GET /api/courses/1/": () => jsonResponse(makeCourse()),
      "GET /api/courses/1/students/": () => jsonResponse([makeEnrollment()]),
    });
    renderApp(routes(), "/courses/1");

    expect(await screen.findByText("beto@example.com")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Quitar" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Editar" })).not.toBeInTheDocument();
  });

  it("muestra el mensaje del backend cuando el curso no existe", async () => {
    mockBackend({
      ...sessionRoutes(teacher),
      "GET /api/courses/9/": () => jsonResponse({ detail: "No encontrado." }, 404),
    });
    renderApp(routes(), "/courses/9");

    expect(await screen.findByText("No encontrado.")).toBeInTheDocument();
  });

  it("avisa si la dirección no tiene un número de curso válido", async () => {
    mockBackend({ ...sessionRoutes(teacher) });
    renderApp(routes(), "/courses/abc");

    expect(await screen.findByText("Curso no encontrado.")).toBeInTheDocument();
  });
});
