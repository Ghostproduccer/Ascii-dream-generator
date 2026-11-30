import { fileURLToPath, URL } from "node:url";

import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import vueDevTools from "vite-plugin-vue-devtools";

// https://vite.dev/config/
export default defineConfig({
  plugins: [vue(), vueDevTools()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  build: {
    rollupOptions: {
      output: {
        // Separate chunk so p5 stays cached across app deploys.
        manualChunks: { p5: ["p5"] },
      },
    },
    // p5 alone is ~1.2 MB and only loads on /generate.
    chunkSizeWarningLimit: 1300,
  },
});
