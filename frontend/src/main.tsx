import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";

import App from "./App";
import { AuthProvider } from "./auth/AuthContext";
import "./styles.css";

// El cliente de TanStack Query guarda en caché los datos del servidor.
const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: false, refetchOnWindowFocus: false },
  },
});

// Los "providers" se anidan de afuera hacia adentro: cada uno ofrece algo a todo lo que
// tiene dentro (caché de datos, rutas, sesión). El orden importa: AuthProvider usa la caché.
// El `!` le dice a TypeScript "confía en mí, este elemento sí existe" (está en index.html).
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider>
          <App />
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
