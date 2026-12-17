import { describe, expect, it } from "vitest";

import { formatDateTime, fromInputValue, toInputValue } from "./datetime";

describe("toInputValue / fromInputValue", () => {
  it("ida y vuelta conservan el instante (a nivel de minutos)", () => {
    const iso = "2026-03-05T12:00:00.000Z";
    expect(fromInputValue(toInputValue(iso))).toBe(iso);
  });

  it("toInputValue entrega el formato que espera el campo datetime-local", () => {
    expect(toInputValue("2026-03-05T12:00:00.000Z")).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
  });

  it("fromInputValue interpreta el texto como hora local y devuelve UTC", () => {
    expect(fromInputValue("2026-03-05T14:30")).toBe(new Date("2026-03-05T14:30").toISOString());
  });

  it("fromInputValue falla con un texto que no es fecha", () => {
    expect(() => fromInputValue("")).toThrow();
  });
});

describe("formatDateTime", () => {
  it("incluye el año", () => {
    expect(formatDateTime("2026-03-05T12:00:00Z")).toContain("2026");
  });
});
