import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { Route, Routes } from "react-router-dom";

import { setAccessToken } from "../api/client";
import { PublicOnlyRoute } from "../auth/routes";
import { jsonResponse, makeUser, mockFetch, renderApp } from "../test/helpers";
import { LoginPage } from "./LoginPage";

function loginRoutes() {
  return (
    <Routes>
      <Route element={<PublicOnlyRoute />}>
        <Route path="/login" element={<LoginPage />} />
      </Route>
      <Route path="/" element={<p>Panel principal</p>} />
    </Routes>
  );
}

async function fillAndSubmit() {
  const user = userEvent.setup();
  await screen.findByRole("button", { name: "Iniciar sesión" });
  await user.type(screen.getByLabelText("Correo electrónico"), "ana@example.com");
  await user.type(screen.getByLabelText("Contraseña"), "ClaveSegura#2026");
  await user.click(screen.getByRole("button", { name: "Iniciar sesión" }));
}

beforeEach(() => setAccessToken(null));

describe("LoginPage", () => {
  it("muestra el error cuando las credenciales son incorrectas", async () => {
    mockFetch((url) => {
      if (url === "/api/auth/login/") {
        return jsonResponse({ detail: "Credenciales incorrectas." }, 401);
      }
      return jsonResponse({ detail: "Sin sesión." }, 401); // intento de restaurar sesión
    });

    renderApp(loginRoutes(), "/login");
    await fillAndSubmit();

    expect(await screen.findByText("Credenciales incorrectas.")).toBeInTheDocument();
  });

  it("envía las credenciales y redirige al panel cuando son correctas", async () => {
    const fetchMock = mockFetch((url) => {
      if (url === "/api/auth/login/") {
        return jsonResponse({ access: "token", user: makeUser() });
      }
      return jsonResponse({ detail: "Sin sesión." }, 401);
    });

    renderApp(loginRoutes(), "/login");
    await fillAndSubmit();

    expect(await screen.findByText("Panel principal")).toBeInTheDocument();

    const loginCall = fetchMock.mock.calls.find(([url]) => url === "/api/auth/login/");
    expect(JSON.parse(loginCall![1]!.body as string)).toEqual({
      email: "ana@example.com",
      password: "ClaveSegura#2026",
    });
  });
});
