import { defineConfig } from 'vite';

// Relative asset paths so the build also works under https://<user>.github.io/spark-path/
export default defineConfig({
  base: './',
});
