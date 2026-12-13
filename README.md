# ExamFlow

Plataforma web para crear, rendir y calificar evaluaciones en línea.
Profesores crean cursos, bancos de preguntas y evaluaciones; estudiantes las rinden con
temporizador validado en el servidor; el sistema califica automáticamente y genera reportes.

**Stack:** Django 5.2 + DRF · PostgreSQL · JWT (refresh en cookie httpOnly) · pytest · GitHub Actions · (React + Vite + TS, próximamente)

## Estado

- [x] Fase 1: base del proyecto, usuarios con roles, autenticación JWT, CI
- [ ] Fase 2: cursos e inscripción por código
- [ ] Fase 3: banco de preguntas y evaluaciones
- [ ] Fase 4: intentos, temporizador, autoguardado y calificación
- [ ] Fase 5: reportes
- [ ] Fase 6: frontend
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

Superusuario
administrador01@gmail.com
Administrador
Password: admin999.