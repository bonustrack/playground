import { fileURLToPath, URL } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, type Connect, type Plugin } from 'vite';

const answerIce: Connect.NextHandleFunction = (_req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify({ iceServers: [], expiresAt: 0 }));
};

const localIce: Plugin = {
  name: 'local-ice',
  configureServer(server) {
    server.middlewares.use('/api/ice', answerIce);
  },
  configurePreviewServer(server) {
    server.middlewares.use('/api/ice', answerIce);
  },
};

const webExtensions = ['.web.tsx', '.web.ts', '.web.jsx', '.web.js', '.tsx', '.ts', '.jsx', '.js'];

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react(), localIce],
  server: { hmr: process.env.PG_NO_HMR ? false : undefined },
  define: { __DEV__: JSON.stringify(mode !== 'production'), global: 'globalThis' },
  resolve: {
    alias: [
      { find: /^react-native$/, replacement: fileURLToPath(new URL('./src/shims/react-native.ts', import.meta.url)) },
      {
        find: /^react-native-svg$/,
        replacement: fileURLToPath(new URL('./node_modules/react-native-svg/lib/module/ReactNativeSVG.web.js', import.meta.url)),
      },
      { find: /^react-native-markdown-display$/, replacement: fileURLToPath(new URL('./src/shims/markdown-display.tsx', import.meta.url)) },
    ],
    extensions: webExtensions,
  },
  optimizeDeps: { rolldownOptions: { resolve: { extensions: webExtensions } } },
}));
