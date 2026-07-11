import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// base condicional:
// - build: '/static/' → los assets los sirve Django/whitenoise en prod.
// - dev: '/' → el dev server responde en http://localhost:5173/ directo
//   (con base fija a /static/, Vite servía la app en /static/ y visitar /
//   mostraba el aviso "public base URL of /static/").
// El proxy manda /api al backend; el admin NO se proxea (rompe CSRF):
// en dev se usa directo en http://localhost:8000/admin/.
export default defineConfig(({ command }) => ({
  plugins: [react()],
  base: command === "build" ? "/static/" : "/",
  server: {
    proxy: {
      "/api": "http://localhost:8000",
    },
  },
}));
