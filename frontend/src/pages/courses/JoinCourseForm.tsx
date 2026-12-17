import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { FormEvent } from "react";
import { useNavigate } from "react-router-dom";

import { courseKeys, coursesApi } from "../../api/courses";
import { FormField } from "../../components/FormField";
import { getFieldErrors, getGeneralMessage } from "../../lib/errors";

// Formulario del estudiante para inscribirse con el código que le dio su profesor.
export function JoinCourseForm() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [code, setCode] = useState("");

  const mutation = useMutation({
    mutationFn: () => coursesApi.join(code),
    onSuccess: (course) => {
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
      <h2>Unirme a un curso</h2>
      {message && (
        <p className="alert error" role="alert">
          {message}
        </p>
      )}
      <FormField
        label="Código de invitación"
        required
        autoComplete="off"
        value={code}
        onChange={(event) => setCode(event.target.value.toUpperCase())}
        errors={fieldErrors.code}
      />
      <button type="submit" className="button inline" disabled={mutation.isPending}>
        {mutation.isPending ? "Uniéndome…" : "Unirme"}
      </button>
    </form>
  );
}
