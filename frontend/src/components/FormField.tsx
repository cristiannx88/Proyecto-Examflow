import { useId } from "react";
import type { InputHTMLAttributes, TextareaHTMLAttributes } from "react";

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

// Igual que FormField, pero para texto largo (varias líneas).
interface TextAreaFieldProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string;
  errors?: string[];
}

export function TextAreaField({ label, errors = [], ...textareaProps }: TextAreaFieldProps) {
  const id = useId();
  const hasErrors = errors.length > 0;

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <textarea
        id={id}
        rows={3}
        aria-invalid={hasErrors}
        aria-describedby={hasErrors ? `${id}-errors` : undefined}
        {...textareaProps}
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

// Lista de errores para un grupo de campos (por ejemplo, las alternativas de una pregunta).
export function FieldErrors({ errors = [] }: { errors?: string[] }) {
  if (errors.length === 0) return null;
  return (
    <ul className="field-errors">
      {errors.map((message) => (
        <li key={message}>{message}</li>
      ))}
    </ul>
  );
}
