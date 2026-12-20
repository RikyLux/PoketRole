import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { projectPlugin } from "./server/progetto.ts";

export default defineConfig({
  base: "./",
  plugins: [projectPlugin()],
  server: { host: "127.0.0.1", port: 5180, strictPort: true },
  build: {
    rollupOptions: {
      input: {
        gioco: fileURLToPath(new URL("./index.html", import.meta.url)),
        editor: fileURLToPath(new URL("./editor.html", import.meta.url)),
        dex: fileURLToPath(new URL("./dex.html", import.meta.url)),
        risorse: fileURLToPath(new URL("./risorse.html", import.meta.url)),
      },
    },
  },
});
