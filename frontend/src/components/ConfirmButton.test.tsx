import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { ConfirmButton } from "./ConfirmButton";

describe("ConfirmButton", () => {
  it("el primer clic pide confirmación y no ejecuta la acción", async () => {
    const onConfirm = vi.fn();
    render(<ConfirmButton label="Quitar" onConfirm={onConfirm} />);

    await userEvent.click(screen.getByRole("button", { name: "Quitar" }));

    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Confirmar" })).toBeInTheDocument();
  });

  it("al confirmar ejecuta la acción una vez y vuelve al estado inicial", async () => {
    const onConfirm = vi.fn();
    render(<ConfirmButton label="Quitar" onConfirm={onConfirm} />);

    await userEvent.click(screen.getByRole("button", { name: "Quitar" }));
    await userEvent.click(screen.getByRole("button", { name: "Confirmar" }));

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Quitar" })).toBeInTheDocument();
  });

  it("cancelar no ejecuta la acción", async () => {
    const onConfirm = vi.fn();
    render(<ConfirmButton label="Quitar" onConfirm={onConfirm} />);

    await userEvent.click(screen.getByRole("button", { name: "Quitar" }));
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Quitar" })).toBeInTheDocument();
  });
});
