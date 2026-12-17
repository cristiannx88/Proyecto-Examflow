// Con el mes en letras no hay confusión entre día y mes (05-03 podría ser 5 de marzo o 3 de mayo).
const dateFormatter = new Intl.DateTimeFormat("es-CL", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

// "2026-03-05T12:00:00Z" -> "5 mar 2026" (en la zona horaria del navegador)
export function formatDate(iso: string): string {
  return dateFormatter.format(new Date(iso));
}

// Acorta un texto largo para mostrarlo en una lista: "Una pregunta muy larga…"
export function truncate(text: string, maxLength: number): string {
  const clean = text.trim().replace(/\s+/g, " ");
  return clean.length <= maxLength ? clean : `${clean.slice(0, maxLength).trimEnd()}…`;
}
