import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

// Lets the built app open without an internet connection: writes sw.js with every built file listed, and a
// VERSION made from their contents, so phones pick up each new build by themselves.
function serviceWorker() {
  return {
    name: "care-hours-sw",
    apply: "build",
    generateBundle(_, bundle) {
      const files = Object.keys(bundle).filter(f => !f.endsWith(".map"));
      const pub = ["manifest.json", "icon-192.png", "icon-512.png", "apple-touch-icon.png"];
      const hash = createHash("sha256");
      for (const f of files.sort()) { const b = bundle[f]; hash.update(f); hash.update(b.type === "chunk" ? b.code : b.source); }
      const version = "care-hours-react-" + hash.digest("hex").slice(0, 12);
      const source = readFileSync(new URL("./src/sw-template.js", import.meta.url), "utf8")
        .replace("__VERSION__", version)
        .replace("__FILES__", JSON.stringify(["./", ...pub, ...files.filter(f => f !== "index.html"), "index.html"]));
      this.emitFile({ type: "asset", fileName: "sw.js", source });
    },
  };
}

// "./" so the built app works from any folder, such as a GitHub Pages subfolder.
export default defineConfig({ plugins: [react(), serviceWorker()], base: "./" });
