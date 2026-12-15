import { useId } from "react";
import type { InputHTMLAttributes } from "react";

// Un campo de formulario reutilizable: etiqueta + input + mensajes de error.
// `extends InputHTMLAttributes<...>` significa que acepta TODAS las propiedades normales
// de un <input> (type, value, onChange, required...), además de `label` y `errors`.
interface FormFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  errors?: string[];
}

export function FormField({ label, errors = [], ...inputProps }: FormFieldProps) {
  const id = useId(); // id único: une la <label> con su <input> (accesibilidad)
  const hasErrors = errors.length > 0;

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        aria-invalid={hasErrors}
        aria-describedby={hasErrors ? `${id}-errors` : undefined}
        {...inputProps}
      />
      {hasErrors && (
        <ul className="field-errors" id={`${id}-errors`}>
          {errors.map((message) => (
            <li key={message}>{message}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
