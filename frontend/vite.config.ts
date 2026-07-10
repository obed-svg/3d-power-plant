import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// base '/static/': en prod los assets se sirven por Django/whitenoise.
// En dev, el proxy manda /api al backend (el admin se usa directo en :8000).
export default defineConfig({
  plugins: [react()],
  base: "/static/",
  server: {
    proxy: {
      "/api": "http://localhost:8000",
    },
  },
});
