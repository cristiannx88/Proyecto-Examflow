# ExamFlow · Frontend

React 18 + TypeScript + Vite. Estado del servidor con TanStack Query y rutas con React Router.

## Cómo ejecutarlo

Necesitas Node 20 o superior y el backend corriendo en `http://localhost:8000`.

```bash
cd frontend
npm install
npm run dev          # http://localhost:5173
```

Otros comandos:

```bash
npm test             # pruebas (Vitest + Testing Library)
npm run typecheck    # revisa los tipos de TypeScript sin compilar
npm run build        # build de producción (revisa tipos y genera dist/)
```

## Estructura

```
src/
├── main.tsx            punto de entrada: monta React y los "providers"
├── App.tsx             tabla de rutas de la aplicación
├── types.ts            tipos compartidos (User, Role, Course...)
├── styles.css          estilos globales
├── api/
│   ├── client.ts       cliente HTTP: token de acceso, refresco automático y errores
│   └── auth.ts         llamadas de autenticación (login, registro, perfil)
├── auth/
│   ├── AuthContext.tsx quién es el usuario actual (login, logout, restaurar sesión)
│   └── routes.tsx      rutas protegidas y rutas solo para visitantes
├── components/         piezas reutilizables (Layout, FormField)
├── lib/errors.ts       convierte los errores del backend en mensajes legibles
├── pages/              una pantalla por archivo
└── test/               configuración y utilidades de las pruebas
```

## Cómo funciona la sesión

1. Al iniciar sesión, el backend devuelve un **access token** (dura 15 minutos) y guarda un
   **refresh token** en una cookie `httpOnly` (JavaScript no puede leerla, así un ataque XSS no la roba).
2. El access token se guarda **solo en memoria** (una variable en `api/client.ts`), nunca en `localStorage`.
3. Si una petición responde 401, el cliente pide un token nuevo con la cookie y repite la petición.
4. Al recargar la página la memoria se borra, así que la app pide un token nuevo con la cookie
   antes de mostrar nada: por eso la sesión sobrevive a un F5.
