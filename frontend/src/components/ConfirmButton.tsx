import { useState } from "react";

interface ConfirmButtonProps {
  label: string;
  confirmLabel?: string;
  onConfirm: () => void;
  disabled?: boolean;
}

// Botón de dos pasos para acciones delicadas (quitar a un estudiante, archivar...).
// El primer clic no hace nada: pide confirmación. Así evitamos errores de un clic accidental.
export function ConfirmButton({
  label,
  confirmLabel = "Confirmar",
  onConfirm,
  disabled = false,
}: ConfirmButtonProps) {
  const [asking, setAsking] = useState(false);

  if (!asking) {
    return (
      <button
        type="button"
        className="button secondary small"
        disabled={disabled}
        onClick={() => setAsking(true)}
      >
        {label}
      </button>
    );
  }

  return (
    <span className="confirm-group">
      <button
        type="button"
        className="button danger small"
        onClick={() => {
          setAsking(false);
          onConfirm();
        }}
      >
        {confirmLabel}
      </button>
      <button type="button" className="button secondary small" onClick={() => setAsking(false)}>
        Cancelar
      </button>
    </span>
  );
}
