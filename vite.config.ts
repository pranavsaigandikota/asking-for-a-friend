import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

/** The source maps are public like the code is. Browsers only open them in the developer tools, so nobody waits for them. */
export default defineConfig({ plugins: [react()], build: { sourcemap: true } });
