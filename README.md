# ExamFlow

Plataforma web para crear, rendir y calificar evaluaciones en línea.
Profesores crean cursos, bancos de preguntas y evaluaciones; estudiantes las rinden con
temporizador validado en el servidor; el sistema califica automáticamente y genera reportes.

**Stack:** Django 5.2 + DRF · PostgreSQL · JWT (refresh en cookie httpOnly) · pytest · GitHub Actions · React 18 + Vite + TypeScript + TanStack Query

## Estado

- [x] Fase 1: base del proyecto, usuarios con roles, autenticación JWT, CI
- [x] Fase 2: cursos e inscripción por código
- [x] Fase 3: banco de preguntas y evaluaciones
- [x] Fase 4: intentos, temporizador, autoguardado y calificación automática
- [x] Fase 5: reportes del profesor
- [ ] Fase 6: frontend (6A: base, login y registro ✔ · 6B: cursos ✔ · 6C: banco de preguntas ✔ · 6D: evaluaciones del profesor ✔)
- [ ] Fase 7: despliegue

## Puesta en marcha (backend)

```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate    |  Linux/Mac: source .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env        # edita DATABASE_URL con tus credenciales de Postgres
python manage.py makemigrations accounts
python manage.py migrate
python manage.py createsuperuser
python manage.py runserver
pytest
```

## Decisiones de diseño

- **Usuario propio con email como identificador** y campo `role` (admin / teacher / student).
- **Registro público solo crea estudiantes.** Los profesores se promueven desde el Django Admin;
  el cliente nunca puede elegir su rol.
- **Access token corto (15 min) en memoria del cliente + refresh token en cookie `httpOnly`**,
  con rotación y lista negra, para que un XSS no pueda robar la sesión larga.
- **Cookie con `path=/api/auth/`**: solo viaja a los endpoints de autenticación.
- El frontend usará un proxy `/api/*` (Netlify) para ser mismo origen y evitar cookies de terceros.
- Tests desde el primer commit y CI con Postgres real (no SQLite).

## API (hasta la Fase 2)

| Método | Ruta | Quién | Descripción |
|---|---|---|---|
| POST | `/api/auth/register/` | público | Registro (siempre crea estudiantes) |
| POST | `/api/auth/login/` | público | Login: access en el body, refresh en cookie |
| POST | `/api/auth/refresh/` | cookie | Nuevo access token (rota el refresh) |
| POST | `/api/auth/logout/` | cualquiera | Invalida el refresh y borra la cookie |
| GET/PATCH | `/api/auth/me/` | autenticado | Perfil |
| GET | `/api/courses/` | autenticado | Cursos propios (profesor), inscritos (estudiante) o todos (admin) |
| POST | `/api/courses/` | profesor | Crear curso (genera código de invitación) |
| GET/PATCH | `/api/courses/{id}/` | dueño / inscrito | Detalle; editar o archivar solo el profesor dueño |
| POST | `/api/courses/{id}/regenerate-code/` | profesor dueño | Invalida el código anterior y genera otro |
| GET | `/api/courses/{id}/students/` | profesor dueño / admin | Lista de estudiantes inscritos |
| DELETE | `/api/courses/{id}/students/{student_id}/` | profesor dueño | Quita a un estudiante del curso |
| POST | `/api/enrollments/join/` | estudiante | Inscribirse con `{"code": "ABCD2345"}` |

Decisiones de la Fase 2:

- **Los cursos se archivan, no se borran**, para conservar evaluaciones y notas históricas.
- **El queryset depende del rol**: un curso ajeno responde 404, no 403, para no revelar que existe.
- **Código de invitación** de 8 caracteres sin ambigüedades (sin 0/O ni 1/I/L), generado con `secrets`,
  único en base de datos y regenerable. Los estudiantes no lo ven.
- La inscripción es única por (curso, estudiante) a nivel de base de datos, no solo en la vista.

## Modelo de datos (hasta la Fase 3)

```mermaid
erDiagram
    USER ||--o{ COURSE : "enseña"
    USER ||--o{ ENROLLMENT : "se inscribe"
    COURSE ||--o{ ENROLLMENT : "tiene"
    COURSE ||--o{ QUESTION : "banco de preguntas"
    COURSE ||--o{ EXAM : "tiene"
    QUESTION ||--o{ CHOICE : "alternativas"
    EXAM ||--o{ EXAM_QUESTION : "incluye"
    QUESTION ||--o{ EXAM_QUESTION : "se usa en"
    EXAM ||--o{ ATTEMPT : "tiene"
    USER ||--o{ ATTEMPT : "rinde"
    ATTEMPT ||--o{ ATTEMPT_QUESTION : "copia de las preguntas"
    ATTEMPT_QUESTION ||--o{ ANSWER : "respuesta"
```

## API de la Fase 3

| Método | Ruta | Quién | Descripción |
|---|---|---|---|
| GET/POST | `/api/questions/` | profesor | Banco de preguntas (filtros: `course`, `type`, `is_archived`, `q`) |
| GET/PATCH/DELETE | `/api/questions/{id}/` | profesor dueño | Ver, editar, archivar o eliminar (si no se usa) |
| GET/POST | `/api/exams/` | todos / profesor | Lista según rol (`?course=`); crear evaluación en borrador |
| GET/PATCH/DELETE | `/api/exams/{id}/` | según rol | Ver, editar, eliminar (solo borradores) |
| POST | `/api/exams/{id}/publish/` | profesor dueño | Publica si pasa las validaciones |
| POST | `/api/exams/{id}/unpublish/` | profesor dueño | Vuelve a borrador |

Decisiones de la Fase 3:

- **Tres tipos de pregunta con una sola representación de alternativas:** opción múltiple y
  verdadero/falso usan `Choice`; en verdadero/falso el servidor genera las dos alternativas.
  La respuesta corta guarda una lista de respuestas aceptadas que se compara normalizada
  (sin mayúsculas, tildes ni espacios sobrantes).
- **A lo sumo una alternativa correcta por pregunta, garantizada por la base de datos**
  (índice único parcial de PostgreSQL), no solo por el serializer.
- **Las preguntas publicadas se congelan:** una pregunta que forma parte de una evaluación
  publicada solo puede archivarse. Una pregunta usada no se elimina, se archiva.
- **Evaluación publicada:** solo admite cambios de título, descripción y fechas; la duración,
  los intentos y las preguntas quedan bloqueados.
- **Nunca se exponen respuestas correctas a estudiantes:** el estudiante ve los datos de la
  evaluación (fechas, duración, puntaje total) pero no sus preguntas; estas llegarán solo
  durante un intento (Fase 4).
- **`CHECK (closes_at > opens_at)`** a nivel de base de datos.

## API de la Fase 4A (rendir evaluaciones)

| Método | Ruta | Descripción |
|---|---|---|
| POST | `/api/attempts/` | `{"exam": id}` inicia un intento (201) o retoma el que está en curso (200) |
| GET | `/api/attempts/` | Mis intentos (`?exam=`) |
| GET | `/api/attempts/{id}/` | Intento con sus preguntas (solo mientras está en curso) |
| PUT | `/api/attempts/{id}/answers/{question_id}/` | Autoguardado de una respuesta (idempotente) |
| POST | `/api/attempts/{id}/submit/` | Envía el intento |

Errores de estado (HTTP 409, con `{"detail", "code"}`): `exam_not_open`, `exam_closed`,
`attempts_exhausted`, `course_archived`, `time_expired`, `attempt_finished`.

Decisiones de la Fase 4A:

- **El servidor es dueño del tiempo.** Al iniciar se fija `deadline = min(inicio + duración, cierre)`.
  El navegador recibe `remaining_seconds` y `server_time` solo para mostrar la cuenta regresiva.
  Una respuesta se acepta hasta `deadline` + una tolerancia configurable (`ATTEMPT_GRACE_SECONDS`).
- **Cierre perezoso, sin Celery:** un intento vencido se marca `expired` cuando alguien lo consulta,
  responde o envía (con `finished_at = deadline`). El comando `python manage.py close_expired_attempts`
  cierra el resto y se puede programar con un cron.
- **Snapshot de preguntas:** al iniciar, las preguntas y sus alternativas se copian al intento. Calificar
  contra la copia hace que editar el banco no altere las notas históricas.
- **Nunca se envían respuestas correctas** durante el intento (ni explicaciones ni respuestas aceptadas).
- **Autoguardado idempotente** con `PUT`; un campo opcional `revision` (contador del cliente) evita que
  una petición atrasada pise a una más nueva.
- **Concurrencia:** iniciar un intento bloquea la fila del estudiante (`SELECT ... FOR UPDATE`) para
  respetar el límite de intentos; responder y enviar bloquean la fila del intento. La base de datos
  impone además un solo intento en curso por estudiante y evaluación (índice único parcial).
- **Una evaluación con intentos no se puede despublicar.**

## Calificación y resultados (Fase 4B)

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/attempts/{id}/review/` | Revisión con respuestas correctas y explicaciones (solo tras el cierre de la evaluación) |

Los intentos terminados exponen `score`, `max_score`, `percentage` y `review_available_at`.
Códigos 409 nuevos: `attempt_in_progress`, `review_not_available`.

Decisiones de la Fase 4B:

- **Se califica al cerrar el intento, en la misma transacción**, ya sea por envío o por tiempo agotado,
  y contra la copia (snapshot) de las preguntas, no contra el banco.
- **Reglas simples y explícitas:** sin crédito parcial ni puntaje negativo. En respuesta corta se compara
  el texto normalizado (sin tildes, mayúsculas ni espacios sobrantes) con la lista de respuestas aceptadas.
- **La nota se ve de inmediato; las respuestas correctas, no.** La revisión se abre cuando cierra la
  evaluación, para que un estudiante no pueda pasarle las respuestas a quien aún la rinde.
- **Calificación idempotente y recalculable:** `python manage.py regrade_attempts` califica intentos sin
  nota, y con `--all` recalcula todos (útil si cambian las reglas).

## Reportes del profesor (Fase 5)

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/exams/{id}/report/` | Notas por estudiante, resumen y acierto por pregunta |
| GET | `/api/exams/{id}/report/csv/` | Lo mismo en CSV (`?delimiter=comma\|semicolon`) |
| GET | `/api/courses/{id}/grades/` | Libro de calificaciones: estudiantes x evaluaciones publicadas |
| GET | `/api/courses/{id}/grades/csv/` | Libro de calificaciones en CSV |

Decisiones de la Fase 5:

- **Con varios intentos cuenta la nota más alta** (en empate, el primer intento que la logró).
- **El promedio de un estudiante usa solo las evaluaciones rendidas**; lo no rendido no cuenta como 0.
  El reporte entrega `status` por evaluación (`completed`, `in_progress`, `not_started`) para que el
  profesor decida cómo tratarlo.
- **Un estudiante que dejó el curso conserva sus notas** (aparece con `enrolled: false`).
- **Estadísticas por pregunta** sobre todos los intentos terminados: sirven para detectar preguntas
  demasiado difíciles, demasiado fáciles o mal formuladas.
- **Antes de reportar se cierran los intentos vencidos** para que ninguna nota quede pendiente.
- **Número constante de consultas** sin importar cuántos estudiantes haya (hay tests que lo vigilan).
- **CSV seguro:** BOM UTF-8 para que Excel muestre bien tildes y ñ, y neutralización de la inyección de
  fórmulas (celdas de texto que empiezan con `=`, `+`, `-` o `@`).
- Acceso: el profesor ve sus cursos; el administrador, todos (solo lectura); el estudiante, nada.

## Frontend (Fase 6)

La aplicación web vive en [`frontend/`](frontend/README.md): React 18, TypeScript, Vite, React Router y
TanStack Query, con pruebas en Vitest + Testing Library.

```bash
cd frontend
npm install
npm run dev     # http://localhost:5173 (con el backend corriendo en :8000)
```

Decisiones de la Fase 6A:

- **Access token solo en memoria, refresh token en cookie `httpOnly`**: un ataque XSS no puede robar
  la sesión larga, y al recargar la página la sesión se restaura sola.
- **Renovación automática y "single-flight":** si una petición recibe 401, el cliente renueva el token y
  repite la petición; si varias fallan a la vez, comparten una sola renovación (el backend rota el
  refresh token, así que usarlo dos veces lo invalidaría).
- **Proxy `/api` en desarrollo** (y en producción con Netlify): frontend y API comparten origen, la cookie
  funciona sin trucos y no hace falta CORS.
- **Rutas protegidas por sesión y por rol**, con redirección de vuelta a la página que se quería visitar.
- **Los errores del backend se convierten en mensajes por campo** (`lib/errors.ts`).

Decisiones de la Fase 6B (cursos):

- **Las acciones delicadas piden confirmación** (generar un código nuevo, quitar a un estudiante,
  archivar) con un botón de dos pasos, en vez de diálogos del navegador.
- **El estudiante nunca ve el código de invitación ni la lista de estudiantes**: la interfaz no los
  muestra y ni siquiera los pide al backend (que además los rechaza).
- **Cada dato tiene una clave de caché** (`courseKeys`): tras una mutación se invalida `courses` y las
  pantallas se actualizan solas, sin recargar ni mantener copias a mano.
- **Paginación** con `keepPreviousData`: la lista no parpadea al cambiar de página.

Decisiones de la Fase 6C (banco de preguntas):

- **Formulario por tipo:** opción múltiple (2 a 6 alternativas, una correcta), verdadero/falso (el servidor
  genera las alternativas) y respuesta corta (una respuesta aceptada por línea).
- **La lógica del formulario está separada de React** (`questionFormLogic.ts`): convertir lo que escribe el
  profesor en lo que espera el backend son funciones simples y fáciles de probar.
- **Validación en dos capas:** el navegador revisa lo básico (enunciado, alternativas vacías) y el servidor
  tiene la última palabra; sus errores se muestran junto al campo correspondiente.
- **Una pregunta usada en una evaluación publicada está bloqueada:** la pantalla lo explica y solo permite
  archivarla, igual que el backend.
- **Filtros en el servidor** (tipo, estado, búsqueda) con paginación; cada combinación tiene su propia caché.

Decisiones de la Fase 6D (evaluaciones del profesor):

- **Fechas bien convertidas:** los campos `datetime-local` trabajan en hora local sin zona; el backend usa
  UTC. `lib/datetime.ts` convierte en ambos sentidos y tiene pruebas de ida y vuelta.
- **Selector de preguntas sin arrastrar y soltar:** botones Subir/Bajar/Quitar y puntaje por pregunta,
  usables con teclado y lectores de pantalla. El banco se pagina y se puede buscar.
- **El formulario refleja las reglas del backend:** una evaluación publicada solo permite editar título,
  descripción y fechas; el resto aparece deshabilitado y ni siquiera se envía. Los motivos por los que no
  se puede publicar o despublicar vienen del servidor y se muestran tal cual.
- **Publicar, despublicar y eliminar piden confirmación**, igual que el resto de acciones delicadas.
- **Lógica fuera de React** (`examFormLogic.ts`): agregar, quitar, ordenar preguntas, validar y armar el
  envío son funciones puras con pruebas propias.
