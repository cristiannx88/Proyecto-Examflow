import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { courseKeys, coursesApi } from "../../api/courses";
import { ConfirmButton } from "../../components/ConfirmButton";
import { getGeneralMessage } from "../../lib/errors";
import type { Course } from "../../types";

// Muestra el código de invitación del curso (solo lo ve el profesor dueño).
export function InviteCodeCard({ course }: { course: Course }) {
  const queryClient = useQueryClient();
  const [copied, setCopied] = useState(false);

  const regenerate = useMutation({
    mutationFn: () => coursesApi.regenerateCode(course.id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: courseKeys.all }),
  });

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(course.invite_code ?? "");
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false); // el navegador no permitió copiar: el código sigue visible para copiarlo a mano
    }
  }

  return (
    <section className="card">
      <h2>Código de invitación</h2>
      <p className="muted">Compártelo con tus estudiantes para que se inscriban en el curso.</p>

      <div className="code-row">
        <code className="invite-code">{course.invite_code}</code>
        <button type="button" className="button secondary small" onClick={() => void copyCode()}>
          {copied ? "¡Copiado!" : "Copiar"}
        </button>
      </div>

      {course.is_archived && (
        <p className="alert warning">El curso está archivado: nadie puede inscribirse con el código.</p>
      )}

      {regenerate.error && (
        <p className="alert error" role="alert">
          {getGeneralMessage(regenerate.error)}
        </p>
      )}

      <ConfirmButton
        label="Generar nuevo código"
        confirmLabel="Confirmar"
        disabled={regenerate.isPending}
        onConfirm={() => regenerate.mutate()}
      />
      <p className="hint">El código anterior dejará de funcionar (los ya inscritos no se ven afectados).</p>
    </section>
  );
}
