import { defineConfig } from "astro/config";

export default defineConfig({
  // The address that is planned for the site. Everything lies in the folder /siliconloom/ there.
  site: "https://godtier812.github.io",
  base: "/siliconloom/",
  trailingSlash: "always",
  devToolbar: { enabled: false },
  vite: {
    // Keeps the license notice of the borrowed math functions in the published scripts.
    build: { rolldownOptions: { output: { comments: { legal: true } } } },
    worker: { format: "es", rolldownOptions: { output: { comments: { legal: true } } } },
  },
});
