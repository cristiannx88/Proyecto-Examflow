import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";

import { useAuth } from "../auth/AuthContext";
import { FormField } from "../components/FormField";
import { getFieldErrors, getGeneralMessage } from "../lib/errors";

export function RegisterPage() {
  const { register } = useAuth();

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  // Error que detectamos en el navegador, antes de molestar al servidor.
  const [localError, setLocalError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: () =>
      register({ email, password, first_name: firstName, last_name: lastName }),
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password !== confirmation) {
      setLocalError("Las contraseñas no coinciden.");
      return;
    }
    setLocalError(null);
    mutation.mutate();
  }

  // Errores del servidor, separados por campo (ej. "ese email ya existe").
  const fieldErrors = getFieldErrors(mutation.error);
  const message = localError ?? (mutation.error ? getGeneralMessage(mutation.error) : null);

  return (
    <div className="auth-page">
      <form className="card auth-card" onSubmit={handleSubmit}>
        <h1>Crear cuenta</h1>

        {message && (
          <p className="alert error" role="alert">
            {message}
          </p>
        )}

        <FormField
          label="Nombre"
          autoComplete="given-name"
          required
          value={firstName}
          onChange={(event) => setFirstName(event.target.value)}
          errors={fieldErrors.first_name}
        />
        <FormField
          label="Apellido"
          autoComplete="family-name"
          required
          value={lastName}
          onChange={(event) => setLastName(event.target.value)}
          errors={fieldErrors.last_name}
        />
        <FormField
          label="Correo electrónico"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          errors={fieldErrors.email}
        />
        <FormField
          label="Contraseña"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          errors={fieldErrors.password}
        />
        <p className="hint">Mínimo 8 caracteres; no puede ser solo números ni una clave común.</p>
        <FormField
          label="Repite la contraseña"
          type="password"
          autoComplete="new-password"
          required
          value={confirmation}
          onChange={(event) => setConfirmation(event.target.value)}
        />

        <button type="submit" className="button" disabled={mutation.isPending}>
          {mutation.isPending ? "Creando cuenta…" : "Crear cuenta"}
        </button>

        <p className="auth-switch">
          ¿Ya tienes cuenta? <Link to="/login">Inicia sesión</Link>
        </p>
      </form>
    </div>
  );
}
