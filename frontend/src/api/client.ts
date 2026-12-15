// Cliente HTTP de la aplicación. Todas las llamadas al backend pasan por `api()`.
// Se encarga de tres cosas:
//   1. Añadir el access token a cada petición.
//   2. Si el token expiró (401), pedir uno nuevo y repetir la petición automáticamente.
//   3. Convertir las respuestas de error en un `ApiError` que el resto de la app entiende.

const API_BASE = "/api";

// El access token vive SOLO en memoria. Si recargas la página, se pierde y se vuelve a
// pedir con la cookie del refresh token. No se guarda en localStorage a propósito:
// cualquier script malicioso de la página podría leerlo allí.
let accessToken: string | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

// "Type guard": una función que le dice a TypeScript "si devuelvo true, `value` es un objeto".
export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// ---------- Errores ----------
export class ApiError extends Error {
  readonly status: number; // código HTTP: 400, 401, 404, 409...
  readonly data: unknown; // cuerpo JSON que mandó el backend (puede ser cualquier cosa)

  constructor(status: number, data: unknown) {
    super(`Error ${status} en la API`);
    this.name = "ApiError";
    this.status = status;
    this.data = data;
  }

  // Los errores 409 del backend traen un `code` (ej. "exam_closed") para distinguirlos.
  get code(): string | undefined {
    return isPlainObject(this.data) && typeof this.data.code === "string"
      ? this.data.code
      : undefined;
  }
}

// ---------- Sesión expirada ----------
// Cuando no se puede renovar el token, el cliente avisa a la app para que cierre la sesión.
// Usamos un "callback" para que este archivo no dependa de React.
let sessionExpiredHandler: (() => void) | null = null;

export function setSessionExpiredHandler(handler: (() => void) | null): void {
  sessionExpiredHandler = handler;
}

// ---------- Renovación del token ----------
// Si varias peticiones fallan con 401 a la vez, solo debe haber UNA renovación en curso:
// el backend rota el refresh token, y usar el mismo dos veces lo invalidaría.
let refreshPromise: Promise<string | null> | null = null;

async function requestNewAccessToken(): Promise<string | null> {
  try {
    const response = await fetch(`${API_BASE}/auth/refresh/`, {
      method: "POST",
      credentials: "same-origin", // envía la cookie del refresh token
    });
    if (!response.ok) {
      accessToken = null;
      return null;
    }
    const data = (await response.json()) as { access: string };
    accessToken = data.access;
    return data.access;
  } catch {
    accessToken = null; // sin conexión u otro fallo de red
    return null;
  }
}

export function refreshAccessToken(): Promise<string | null> {
  if (refreshPromise === null) {
    refreshPromise = requestNewAccessToken().finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
}

// ---------- Peticiones ----------
interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown; // se envía como JSON
  auth?: boolean; // false = no enviar token ni intentar renovarlo (login, registro...)
  signal?: AbortSignal; // permite cancelar la petición
}

function send(path: string, options: RequestOptions): Promise<Response> {
  const { method = "GET", body, auth = true, signal } = options;
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (auth && accessToken) headers["Authorization"] = `Bearer ${accessToken}`;

  return fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: "same-origin",
    signal,
  });
}

// Lee el cuerpo de la respuesta. Devuelve undefined si no hay cuerpo o no es JSON.
async function readBody(response: Response): Promise<unknown> {
  if (response.status === 204) return undefined;
  const text = await response.text();
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

// `<T>` es el tipo de dato que esperas recibir. Ejemplo: api<User>("/auth/me/")
// le dice a TypeScript que el resultado es un User.
export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  let response = await send(path, options);

  if (response.status === 401 && options.auth !== false) {
    const newToken = await refreshAccessToken();
    if (newToken === null) {
      sessionExpiredHandler?.(); // `?.()` = "llámala solo si existe"
    } else {
      response = await send(path, options); // repite la petición con el token nuevo
    }
  }

  const data = await readBody(response);
  if (!response.ok) throw new ApiError(response.status, data);
  return data as T;
}
