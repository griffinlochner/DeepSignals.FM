import { resolve } from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, "index.html"),
        notFound: resolve(import.meta.dirname, "404.html"),
        about: resolve(import.meta.dirname, "about/index.html"),
        player: resolve(import.meta.dirname, "player/index.html"),
        submissions: resolve(import.meta.dirname, "submissions/index.html"),
        updates: resolve(import.meta.dirname, "updates/index.html"),
      },
    },
  },
});
