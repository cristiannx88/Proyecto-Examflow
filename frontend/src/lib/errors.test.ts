import { describe, expect, it } from "vitest";

import { ApiError } from "../api/client";
import { getFieldErrors, getGeneralMessage } from "./errors";

describe("getFieldErrors", () => {
  it("separa los errores por campo", () => {
    const error = new ApiError(400, {
      email: ["Ya existe una cuenta con este email."],
      password: ["Muy corta.", "Muy común."],
    });
    expect(getFieldErrors(error)).toEqual({
      email: ["Ya existe una cuenta con este email."],
      password: ["Muy corta.", "Muy común."],
    });
  });

  it("ignora los errores generales", () => {
    const error = new ApiError(401, { detail: "Credenciales incorrectas." });
    expect(getFieldErrors(error)).toEqual({});
  });

  it("trata `code` como campo cuando es una lista (código de invitación)", () => {
    const error = new ApiError(400, { code: ["Código de invitación inválido."] });
    expect(getFieldErrors(error)).toEqual({ code: ["Código de invitación inválido."] });
  });

  it("no trata como campo el `code` de un error 409", () => {
    const error = new ApiError(409, { detail: "La evaluación ya cerró.", code: "exam_closed" });
    expect(getFieldErrors(error)).toEqual({});
  });

  it("devuelve un objeto vacío si no es un ApiError", () => {
    expect(getFieldErrors(new Error("x"))).toEqual({});
  });
});

describe("getGeneralMessage", () => {
  it("usa el campo detail", () => {
    const error = new ApiError(401, { detail: "Credenciales incorrectas." });
    expect(getGeneralMessage(error)).toBe("Credenciales incorrectas.");
  });

  it("une los non_field_errors", () => {
    const error = new ApiError(400, { non_field_errors: ["Uno.", "Dos."] });
    expect(getGeneralMessage(error)).toBe("Uno. Dos.");
  });

  it("devuelve null si el error se explica solo con los campos", () => {
    const error = new ApiError(400, { email: ["Inválido."] });
    expect(getGeneralMessage(error)).toBeNull();
  });

  it("avisa de un error del servidor", () => {
    expect(getGeneralMessage(new ApiError(500, undefined))).toMatch(/servidor/i);
  });

  it("avisa cuando no hay conexión", () => {
    expect(getGeneralMessage(new TypeError("Failed to fetch"))).toMatch(/conectar/i);
  });
});
