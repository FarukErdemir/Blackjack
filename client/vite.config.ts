import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    host: true,
    // atomic-save temp dirs on Windows can crash the watcher with EBUSY
    watch: { ignored: ["**/.*.tmpdir/**", "**/.*.tmp"] },
  },
});
