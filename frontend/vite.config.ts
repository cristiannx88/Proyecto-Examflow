import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // En desarrollo, todo lo que empiece con /api se reenvía al backend de Django.
    // Así el navegador cree que frontend y backend son el MISMO sitio, y la cookie del
    // refresh token funciona sin configurar CORS (en producción lo hace Netlify).
    proxy: {
      "/api": { target: "http://localhost:8000" },
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: "./src/test/setup.ts",
    css: false,
  },
});
