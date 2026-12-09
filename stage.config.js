import { defineConfig } from '@stage-labs/config';

export default defineConfig({ type: 'library', knip: { entry: ['src/main.tsx', 'vite.config.ts'], project: ['src/**/*.{ts,tsx}'] } });
