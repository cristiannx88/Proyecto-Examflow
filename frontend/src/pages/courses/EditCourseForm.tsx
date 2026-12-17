import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { FormEvent } from "react";

import { courseKeys, coursesApi } from "../../api/courses";
import { FormField, TextAreaField } from "../../components/FormField";
import { getFieldErrors, getGeneralMessage } from "../../lib/errors";
import type { Course } from "../../types";

interface EditCourseFormProps {
  course: Course;
  onDone: () => void; // se llama al guardar o cancelar, para cerrar el formulario
}

export function EditCourseForm({ course, onDone }: EditCourseFormProps) {
  const queryClient = useQueryClient();
  // El estado empieza con los valores actuales del curso.
  const [name, setName] = useState(course.name);
  const [description, setDescription] = useState(course.description);

  const mutation = useMutation({
    mutationFn: () => coursesApi.update(course.id, { name, description }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: courseKeys.all });
      onDone();
    },
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    mutation.mutate();
  }

  const fieldErrors = getFieldErrors(mutation.error);
  const message = mutation.error ? getGeneralMessage(mutation.error) : null;

  return (
    <form onSubmit={handleSubmit}>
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
        label="Descripción"
        value={description}
        onChange={(event) => setDescription(event.target.value)}
        errors={fieldErrors.description}
      />
      <div className="actions">
        <button type="submit" className="button inline" disabled={mutation.isPending}>
          {mutation.isPending ? "Guardando…" : "Guardar cambios"}
        </button>
        <button type="button" className="button secondary" onClick={onDone}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
