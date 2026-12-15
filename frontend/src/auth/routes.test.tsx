import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { Route, Routes } from "react-router-dom";

import { setAccessToken } from "../api/client";
import { jsonResponse, makeUser, mockFetch, renderApp } from "../test/helpers";
import { ProtectedRoute } from "./routes";

function routes() {
  return (
    <Routes>
      <Route path="/login" element={<p>Pantalla de login</p>} />
      <Route path="/" element={<p>Inicio</p>} />
      <Route element={<ProtectedRoute />}>
        <Route path="/secreto" element={<p>Contenido protegido</p>} />
      </Route>
      <Route element={<ProtectedRoute roles={["teacher"]} />}>
        <Route path="/docente" element={<p>Zona docente</p>} />
      </Route>
    </Routes>
  );
}

// Simula un backend donde la sesión se puede restaurar con el usuario dado (o no hay sesión).
function backendWithSession(user: ReturnType<typeof makeUser> | null) {
  mockFetch((url) => {
    if (user === null) return jsonResponse({ detail: "Sin sesión." }, 401);
    if (url === "/api/auth/refresh/") return jsonResponse({ access: "token" });
    if (url === "/api/auth/me/") return jsonResponse(user);
    return jsonResponse({}, 404);
  });
}

beforeEach(() => setAccessToken(null));

describe("ProtectedRoute", () => {
  it("manda al login a quien no tiene sesión", async () => {
    backendWithSession(null);
    renderApp(routes(), "/secreto");

    expect(await screen.findByText("Pantalla de login")).toBeInTheDocument();
    expect(screen.queryByText("Contenido protegido")).not.toBeInTheDocument();
  });

  it("deja pasar a quien tiene sesión", async () => {
    backendWithSession(makeUser());
    renderApp(routes(), "/secreto");

    expect(await screen.findByText("Contenido protegido")).toBeInTheDocument();
  });

  it("redirige al inicio si el rol no corresponde", async () => {
    backendWithSession(makeUser({ role: "student" }));
    renderApp(routes(), "/docente");

    expect(await screen.findByText("Inicio")).toBeInTheDocument();
    expect(screen.queryByText("Zona docente")).not.toBeInTheDocument();
  });

  it("permite entrar al rol correcto", async () => {
    backendWithSession(makeUser({ role: "teacher" }));
    renderApp(routes(), "/docente");

    expect(await screen.findByText("Zona docente")).toBeInTheDocument();
  });
});
