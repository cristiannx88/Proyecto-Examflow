import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { Route, Routes } from "react-router-dom";

import { setAccessToken } from "../api/client";
import { PublicOnlyRoute } from "../auth/routes";
import { jsonResponse, mockFetch, renderApp } from "../test/helpers";
import { RegisterPage } from "./RegisterPage";

function registerRoutes() {
  return (
    <Routes>
      <Route element={<PublicOnlyRoute />}>
        <Route path="/register" element={<RegisterPage />} />
      </Route>
    </Routes>
  );
}

async function fillForm(confirmation: string) {
  const user = userEvent.setup();
  await screen.findByRole("button", { name: "Crear cuenta" });
  await user.type(screen.getByLabelText("Nombre"), "Ana");
  await user.type(screen.getByLabelText("Apellido"), "Pérez");
  await user.type(screen.getByLabelText("Correo electrónico"), "ana@example.com");
  await user.type(screen.getByLabelText("Contraseña"), "ClaveSegura#2026");
  await user.type(screen.getByLabelText("Repite la contraseña"), confirmation);
  await user.click(screen.getByRole("button", { name: "Crear cuenta" }));
}

beforeEach(() => setAccessToken(null));

describe("RegisterPage", () => {
  it("avisa si las contraseñas no coinciden, sin llamar al servidor", async () => {
    const fetchMock = mockFetch(() => jsonResponse({ detail: "Sin sesión." }, 401));

    renderApp(registerRoutes(), "/register");
    await fillForm("otra-clave");

    expect(await screen.findByText("Las contraseñas no coinciden.")).toBeInTheDocument();
    const registerCalls = fetchMock.mock.calls.filter(([url]) => url === "/api/auth/register/");
    expect(registerCalls).toHaveLength(0);
  });

  it("muestra el error de un campo que devuelve el servidor", async () => {
    mockFetch((url) =>
      url === "/api/auth/register/"
        ? jsonResponse({ email: ["Ya existe una cuenta con este email."] }, 400)
        : jsonResponse({ detail: "Sin sesión." }, 401),
    );

    renderApp(registerRoutes(), "/register");
    await fillForm("ClaveSegura#2026");

    expect(
      await screen.findByText("Ya existe una cuenta con este email."),
    ).toBeInTheDocument();
  });
});
