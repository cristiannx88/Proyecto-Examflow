// Los campos <input type="datetime-local"> trabajan con textos como "2026-03-05T14:30"
// (sin zona horaria, en la hora del usuario). El backend usa fechas ISO completas en UTC
// ("2026-03-05T17:30:00.000Z"). Estas funciones convierten entre ambos formatos.

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

// ISO del backend -> valor para el campo de fecha, en la hora local del navegador.
export function toInputValue(iso: string): string {
  const date = new Date(iso);
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  return `${day}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

// Valor del campo de fecha (hora local) -> ISO en UTC para enviar al backend.
// Lanza un error si el texto no es una fecha válida: se debe validar antes de llamarla.
export function fromInputValue(value: string): string {
  return new Date(value).toISOString();
}

const dateTimeFormatter = new Intl.DateTimeFormat("es-CL", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

// "2026-03-05T17:30:00Z" -> "5 mar 2026, 14:30" (en la hora del navegador)
export function formatDateTime(iso: string): string {
  return dateTimeFormatter.format(new Date(iso));
}
