import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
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

const CHUNKS_ID = 'virtual:chunks';
const SIZES_ID = 'virtual:public-sizes/';
const CHUNKS_SLOT = '__PG_CHUNKS__';
const SRC = fileURLToPath(new URL('./src/', import.meta.url));
const PUBLIC = fileURLToPath(new URL('./public/', import.meta.url));

function publicFiles(path: string): string[] {
  if (statSync(join(PUBLIC, path)).isFile()) return [path];
  return readdirSync(join(PUBLIC, path))
    .map((name) => `${path}/${name}`)
    .filter((file) => statSync(join(PUBLIC, file)).isFile());
}

function publicModule(path: string): string {
  const sizes: Record<string, number> = {};
  const versions: Record<string, string> = {};
  for (const file of publicFiles(path)) {
    sizes[file] = statSync(join(PUBLIC, file)).size;
    versions[file] = createHash('sha1').update(readFileSync(join(PUBLIC, file))).digest('hex').slice(0, 8);
  }
  return `export default ${JSON.stringify(sizes)};\nexport const versions = ${JSON.stringify(versions)};`;
}

function loadSizes(): Plugin {
  let build = false;
  return {
    name: 'load-sizes',
    configResolved(config) {
      build = config.command === 'build';
    },
    resolveId(id) {
      return id === CHUNKS_ID || id.startsWith(SIZES_ID) ? `\0${id}` : null;
    },
    load(id) {
      if (id === `\0${CHUNKS_ID}`) return build ? `export default JSON.parse('${CHUNKS_SLOT}');` : 'export default null;';
      if (id.startsWith(`\0${SIZES_ID}`)) return publicModule(id.slice(SIZES_ID.length + 1));
      return null;
    },
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const files: string[] = [];
        const sizes: number[] = [];
        const index = new Map<string, number>();
        const add = (name: string): number => {
          const known = index.get(name);
          if (known !== undefined) return known;
          const item = bundle[name];
          index.set(name, files.length);
          files.push(name);
          sizes.push(item ? Buffer.byteLength(item.type === 'chunk' ? item.code : item.source) : 0);
          return files.length - 1;
        };
        const closure = (name: string, into: Set<string>): Set<string> => {
          const item = bundle[name];
          if (into.has(name) || !item) return into;
          into.add(name);
          if (item.type === 'chunk') {
            for (const dep of item.imports) closure(dep, into);
            for (const css of item.viteMetadata?.importedCss ?? []) into.add(css);
          }
          return into;
        };
        const chunks = Object.values(bundle).flatMap((item) => (item.type === 'chunk' ? [item] : []));
        const boot = new Set<string>();
        for (const chunk of chunks) if (chunk.isEntry) closure(chunk.fileName, boot);
        const entries: Record<string, number[]> = {};
        const assets: Record<string, number[]> = {};
        for (const chunk of chunks) {
          if (!chunk.isDynamicEntry || !chunk.facadeModuleId?.startsWith(SRC)) continue;
          const key = relative(SRC, chunk.facadeModuleId).replace(/\.[^./]+$/, '');
          entries[key] = [...closure(chunk.fileName, new Set())].filter((name) => !boot.has(name)).map(add);
          const extra = [...(chunk.viteMetadata?.importedAssets ?? [])].filter((name) => /\.(js|wasm)$/.test(name));
          if (extra.length > 0) assets[key] = extra.map(add);
        }
        const map = JSON.stringify({ files, sizes, entries, assets }).replace(/[\\']/g, '\\$&');
        const slot = new RegExp(`(['"\`])${CHUNKS_SLOT}\\1`);
        for (const chunk of chunks) if (slot.test(chunk.code)) chunk.code = chunk.code.replace(slot, `'${map}'`);
      },
    },
  };
}

const shim = (name: string): string => fileURLToPath(new URL(`./src/shims/${name}`, import.meta.url));

const SHIMMED: Record<string, string> = {
  '@stage-labs/kit/src/react-native/spinner.tsx': 'af7a9e394550',
  '@stage-labs/kit/src/react-native/fonts.load.ts': '5620afdc4d25',
  '@stage-labs/kit/src/react-native/fonts.ts': '1392f35a301e',
  '@stage-labs/kit/src/react-native/check-box.tsx': '1d635d9488e6',
  '@stage-labs/kit/src/react-native/icon.tsx': 'eff69bcf13ea',
  'react-native-gesture-handler/lib/module/components/GestureHandlerRootView.web.js': '42802b8dec2b',
};

const kitShims: Plugin = {
  name: 'kit-shims',
  enforce: 'pre',
  buildStart() {
    for (const [file, hash] of Object.entries(SHIMMED)) {
      const source = readFileSync(fileURLToPath(new URL(`./node_modules/${file}`, import.meta.url)));
      if (!createHash('sha256').update(source).digest('hex').startsWith(hash)) this.error(`${file} changed: review its shim in src/shims and update its hash`);
    }
  },
  resolveId(source, importer) {
    const from = importer?.split('/@stage-labs/kit/src/react-native/')[1];
    if (source === '@stage-labs/kit/react-native/spinner' || (from && source === './spinner')) return shim('kit-spinner.tsx');
    if (from && source === './fonts.load') return shim('kit-fonts.ts');
    if (from === 'check-box.tsx' && source === './icon') return shim('kit-icon.tsx');
    if (from === 'dialog.tsx' && source === 'react-native-gesture-handler') return shim('gesture-handler.tsx');
    return null;
  },
};

const webExtensions = ['.web.tsx', '.web.ts', '.web.jsx', '.web.js', '.tsx', '.ts', '.jsx', '.js'];

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [kitShims, react(), localIce, loadSizes()],
  server: { hmr: process.env.PG_NO_HMR ? false : undefined },
  define: { __DEV__: JSON.stringify(mode !== 'production'), global: 'globalThis' },
  resolve: {
    alias: [
      { find: /^react-native$/, replacement: shim('react-native.ts') },
      {
        find: /^react-native-svg$/,
        replacement: fileURLToPath(new URL('./node_modules/react-native-svg/lib/module/ReactNativeSVG.web.js', import.meta.url)),
      },
      { find: /^react-native-markdown-display$/, replacement: shim('markdown-display.tsx') },
      { find: /^@faker-js\/faker\/locale\/en$/, replacement: shim('faker.ts') },
    ],
    extensions: webExtensions,
  },
  optimizeDeps: { rolldownOptions: { plugins: [kitShims], resolve: { extensions: webExtensions } } },
}));
