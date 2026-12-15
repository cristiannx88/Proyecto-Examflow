import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";

import { useAuth } from "../auth/AuthContext";
import { FormField } from "../components/FormField";
import { getGeneralMessage } from "../lib/errors";

export function LoginPage() {
  const { login } = useAuth();

  // Estado de cada campo del formulario ("formulario controlado": React guarda lo que se escribe).
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  // useMutation = una acción que cambia algo en el servidor (login, crear, enviar...).
  // Nos da `isPending` (cargando) y `error` ya resueltos, sin escribirlos a mano.
  // Tras iniciar sesión, PublicOnlyRoute detecta al usuario y redirige solo.
  const mutation = useMutation({ mutationFn: () => login(email, password) });

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); // evita que el navegador recargue la página
    mutation.mutate();
  }

  const message = mutation.error ? getGeneralMessage(mutation.error) : null;

  return (
    <div className="auth-page">
      <form className="card auth-card" onSubmit={handleSubmit}>
        <h1>Iniciar sesión</h1>

        {message && (
          <p className="alert error" role="alert">
            {message}
          </p>
        )}

        <FormField
          label="Correo electrónico"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <FormField
          label="Contraseña"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />

        <button type="submit" className="button" disabled={mutation.isPending}>
          {mutation.isPending ? "Ingresando…" : "Iniciar sesión"}
        </button>

        <p className="auth-switch">
          ¿No tienes cuenta? <Link to="/register">Regístrate</Link>
        </p>
      </form>
    </div>
  );
}
