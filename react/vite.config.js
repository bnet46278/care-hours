import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// "./" so the built app works from any folder, such as a GitHub Pages subfolder.
export default defineConfig({ plugins: [react()], base: "./" });
