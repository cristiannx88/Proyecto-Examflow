import { beforeEach, describe, expect, it, vi } from "vitest";

import { jsonResponse, mockFetch } from "../test/helpers";
import { ApiError, api, setAccessToken, setSessionExpiredHandler } from "./client";

const REFRESH_URL = "/api/auth/refresh/";

function authorizationOf(init: RequestInit | undefined): string | undefined {
  return (init?.headers as Record<string, string> | undefined)?.Authorization;
}

beforeEach(() => {
  setAccessToken(null);
  setSessionExpiredHandler(null);
});

describe("api()", () => {
  it("devuelve el JSON de una respuesta correcta", async () => {
    mockFetch(() => jsonResponse({ id: 1 }));
    await expect(api<{ id: number }>("/courses/")).resolves.toEqual({ id: 1 });
  });

  it("devuelve undefined en una respuesta 204", async () => {
    mockFetch(() => new Response(null, { status: 204 }));
    await expect(api<void>("/auth/logout/", { method: "POST" })).resolves.toBeUndefined();
  });

  it("envía el access token en la cabecera Authorization", async () => {
    const fetchMock = mockFetch(() => jsonResponse({}));
    setAccessToken("mi-token");
    await api("/courses/");
    expect(authorizationOf(fetchMock.mock.calls[0][1])).toBe("Bearer mi-token");
  });

  it("no envía el token cuando auth es false", async () => {
    const fetchMock = mockFetch(() => jsonResponse({}));
    setAccessToken("mi-token");
    await api("/auth/login/", { method: "POST", body: {}, auth: false });
    expect(authorizationOf(fetchMock.mock.calls[0][1])).toBeUndefined();
  });

  it("lanza un ApiError con el estado y los datos del backend", async () => {
    mockFetch(() => jsonResponse({ email: ["Obligatorio."] }, 400));
    await expect(api("/auth/register/", { method: "POST", body: {} })).rejects.toMatchObject({
      status: 400,
      data: { email: ["Obligatorio."] },
    });
  });

  it("expone el código de los errores 409", async () => {
    mockFetch(() => jsonResponse({ detail: "Cerrada.", code: "exam_closed" }, 409));
    const error = await api("/attempts/", { method: "POST", body: {} }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).code).toBe("exam_closed");
  });
});

describe("renovación automática del token", () => {
  it("ante un 401 renueva el token y repite la petición", async () => {
    const fetchMock = mockFetch((url, init) => {
      if (url === REFRESH_URL) return jsonResponse({ access: "token-nuevo" });
      return authorizationOf(init) === "Bearer token-nuevo"
        ? jsonResponse({ ok: true })
        : jsonResponse({ detail: "Token expirado." }, 401);
    });
    setAccessToken("token-viejo");

    await expect(api<{ ok: boolean }>("/courses/")).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(3); // intento, renovación, reintento
  });

  it("si no se puede renovar, avisa de que la sesión expiró", async () => {
    mockFetch((url) =>
      url === REFRESH_URL ? jsonResponse({ detail: "Inválido." }, 401) : jsonResponse({}, 401),
    );
    const onExpired = vi.fn();
    setSessionExpiredHandler(onExpired);
    setAccessToken("token-viejo");

    await expect(api("/courses/")).rejects.toMatchObject({ status: 401 });
    expect(onExpired).toHaveBeenCalledTimes(1);
  });

  it("no intenta renovar cuando auth es false (ej. contraseña incorrecta)", async () => {
    const fetchMock = mockFetch(() => jsonResponse({ detail: "Credenciales." }, 401));
    await expect(
      api("/auth/login/", { method: "POST", body: {}, auth: false }),
    ).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("varias peticiones con 401 a la vez comparten UNA sola renovación", async () => {
    const fetchMock = mockFetch((url, init) => {
      if (url === REFRESH_URL) {
        // La renovación tarda un poco: las dos peticiones coinciden en el tiempo.
        return new Promise<Response>((resolve) =>
          setTimeout(() => resolve(jsonResponse({ access: "token-nuevo" })), 20),
        ) as unknown as Response;
      }
      return authorizationOf(init) === "Bearer token-nuevo"
        ? jsonResponse({ ok: true })
        : jsonResponse({}, 401);
    });
    setAccessToken("token-viejo");

    await Promise.all([api("/courses/"), api("/exams/")]);

    const refreshCalls = fetchMock.mock.calls.filter(([url]) => url === REFRESH_URL);
    expect(refreshCalls).toHaveLength(1);
  });
});
