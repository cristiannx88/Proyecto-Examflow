import { describe, expect, it } from "vitest";

import { formatDate, truncate } from "./format";

describe("formatDate", () => {
  it("formatea una fecha ISO incluyendo el año", () => {
    const text = formatDate("2026-03-05T12:00:00Z");
    expect(text).toContain("2026");
    expect(text).not.toContain("Invalid");
  });

  it("no cambia de año por la zona horaria a mediodía", () => {
    expect(formatDate("2026-07-15T12:00:00Z")).toContain("2026");
  });
});

describe("truncate", () => {
  it("deja intacto un texto corto", () => {
    expect(truncate("Hola mundo", 20)).toBe("Hola mundo");
  });

  it("corta un texto largo y agrega puntos suspensivos", () => {
    expect(truncate("Una pregunta bastante larga", 10)).toBe("Una pregun…");
  });

  it("colapsa saltos de línea y espacios repetidos", () => {
    expect(truncate("Línea uno\n\n   línea dos", 50)).toBe("Línea uno línea dos");
  });
});
