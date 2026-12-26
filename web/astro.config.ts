import { defineConfig } from "astro/config";

export default defineConfig({
  devToolbar: { enabled: false },
  vite: {
    // Keeps the license notice of the borrowed math functions in the published script.
    build: { rolldownOptions: { output: { comments: { legal: true } } } },
  },
});
