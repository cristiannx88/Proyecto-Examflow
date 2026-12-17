import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { FormEvent } from "react";
import { useNavigate } from "react-router-dom";

import { courseKeys, coursesApi } from "../../api/courses";
import { FormField, TextAreaField } from "../../components/FormField";
import { getFieldErrors, getGeneralMessage } from "../../lib/errors";

// Formulario del profesor para crear un curso.
export function CreateCourseForm() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");

  const mutation = useMutation({
    mutationFn: () => coursesApi.create({ name, description }),
    onSuccess: (course) => {
      // Marcamos la lista de cursos como desactualizada y llevamos al profesor al curso nuevo,
      // donde puede ver su código de invitación.
      void queryClient.invalidateQueries({ queryKey: courseKeys.all });
      navigate(`/courses/${course.id}`);
    },
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    mutation.mutate();
  }

  const fieldErrors = getFieldErrors(mutation.error);
  const message = mutation.error ? getGeneralMessage(mutation.error) : null;

  return (
    <form className="card" onSubmit={handleSubmit}>
      <h2>Crear curso</h2>
      {message && (
        <p className="alert error" role="alert">
          {message}
        </p>
      )}
      <FormField
        label="Nombre del curso"
        required
        maxLength={150}
        value={name}
        onChange={(event) => setName(event.target.value)}
        errors={fieldErrors.name}
      />
      <TextAreaField
        label="Descripción (opcional)"
        value={description}
        onChange={(event) => setDescription(event.target.value)}
        errors={fieldErrors.description}
      />
      <button type="submit" className="button inline" disabled={mutation.isPending}>
        {mutation.isPending ? "Creando…" : "Crear curso"}
      </button>
    </form>
  );
}
