import { useParams } from "react-router-dom";

// Lee un parámetro numérico de la URL (/courses/3/questions -> courseId = 3).
// Devuelve null si no existe o no es un número entero válido.
export function useNumericParam(name: string): number | null {
  const params = useParams();
  const value = Number(params[name]);
  return Number.isInteger(value) ? value : null;
}
