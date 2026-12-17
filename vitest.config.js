import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.js'],
    environment: 'node',
    environmentOptions: {
      happyDOM: { url: 'http://localhost:4173/', settings: { disableCSSFileLoading: true, disableJavaScriptFileLoading: true } },
    },
  },
});
