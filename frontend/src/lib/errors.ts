import { ApiError, isPlainObject } from "../api/client";

// El backend devuelve los errores en formas distintas:
//   { "detail": "Credenciales incorrectas." }
//   { "email": ["Ya existe una cuenta con este email."], "password": ["Muy corta."] }
//   { "non_field_errors": ["..."] }  o simplemente una lista de textos
// Estas funciones los convierten en algo fácil de mostrar en pantalla.

// Recorre cualquier estructura y junta todos los textos que encuentre.
function collectMessages(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(collectMessages);
  if (isPlainObject(value)) return Object.values(value).flatMap(collectMessages);
  return [];
}

const GENERAL_KEYS = new Set(["detail", "non_field_errors"]);

// Errores asociados a un campo concreto: { email: ["..."], password: ["..."] }
export function getFieldErrors(error: unknown): Record<string, string[]> {
  if (!(error instanceof ApiError) || !isPlainObject(error.data)) return {};
  const result: Record<string, string[]> = {};
  for (const [key, value] of Object.entries(error.data)) {
    // En los errores 409 `code` es un texto con el motivo ("exam_closed"); pero en la
    // inscripción `code` es un CAMPO del formulario (el código de invitación) y viene como lista.
    const isErrorCode = key === "code" && typeof value === "string";
    if (!GENERAL_KEYS.has(key) && !isErrorCode) result[key] = collectMessages(value);
  }
  return result;
}

// Mensaje general para mostrar arriba del formulario. Devuelve null si el error se
// explica solo con los errores de los campos.
export function getGeneralMessage(error: unknown): string | null {
  if (!(error instanceof ApiError)) {
    return "No se pudo conectar con el servidor. Revisa tu conexión.";
  }
  const data = error.data;
  const general = isPlainObject(data)
    ? [...collectMessages(data.detail), ...collectMessages(data.non_field_errors)]
    : collectMessages(data);
  if (general.length > 0) return general.join(" ");
  if (error.status >= 500) return "Error del servidor. Inténtalo de nuevo en unos minutos.";
  if (Object.keys(getFieldErrors(error)).length > 0) return null;
  return "No se pudo completar la acción.";
}
