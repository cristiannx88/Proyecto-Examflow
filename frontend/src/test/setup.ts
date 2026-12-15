// Se ejecuta antes de las pruebas.
import "@testing-library/jest-dom/vitest"; // añade matchers como toBeInTheDocument()
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

afterEach(() => {
  cleanup(); // desmonta lo que dibujó la prueba anterior
  vi.unstubAllGlobals(); // restaura `fetch`
});
