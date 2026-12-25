import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { createReadStream, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const webDirectory = dirname(fileURLToPath(import.meta.url));
const wasmDirectory = resolve(webDirectory, 'node_modules/@mediapipe/tasks-vision/wasm');
const wasmFiles = ['vision_wasm_module_internal.js', 'vision_wasm_module_internal.wasm'];
const localInferenceFiles = [
  '/models/efficientdet_lite0_int8.tflite',
  ...wasmFiles.map((file) => `/wasm/${file}`),
];

function workerSource(urls, development = false) {
  const staticStrategy = development
    ? "fetch(request).then((response) => { if (response.ok) { const copy = response.clone(); caches.open(CACHE).then((cache) => cache.put(request, copy)); } return response; }).catch(() => caches.match(request))"
    : "caches.match(request).then((cached) => cached || fetch(request).then((response) => { if (response.ok) { const copy = response.clone(); caches.open(CACHE).then((cache) => cache.put(request, copy)); } return response; }))";
  return `const CACHE = 'assistive-vision-shell-v2${development ? '-dev' : ''}';\nconst SHELL = ${JSON.stringify([...new Set(urls)])};\n\nself.addEventListener('install', (event) => { event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting())); });\nself.addEventListener('activate', (event) => { event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith('assistive-vision-shell-') && key !== CACHE).map((key) => caches.delete(key)))).then(() => self.clients.claim())); });\nself.addEventListener('fetch', (event) => { const request = event.request; if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return; if (request.mode === 'navigate') { event.respondWith(fetch(request).then((response) => { if (response.ok) { const copy = response.clone(); caches.open(CACHE).then((cache) => cache.put('/', copy)); } return response; }).catch(async () => (await caches.match(request)) || (await caches.match('/')) || caches.match('/offline.html')); return; } event.respondWith(${staticStrategy}); });\n`;
}

function appShellWorker() {
  return {
    name: 'app-shell-worker',
    configureServer(server) {
      server.middlewares.use('/sw.js', (_request, response) => {
        response.setHeader('Content-Type', 'text/javascript; charset=utf-8');
        response.setHeader('Service-Worker-Allowed', '/');
        response.end(workerSource(['/', '/offline.html', '/manifest.webmanifest', '/icons/app-icon.svg', ...localInferenceFiles], true));
      });
      server.middlewares.use((request, response, next) => {
        const pathname = new URL(request.url, 'http://localhost').pathname;
        const filename = pathname.split('/').pop();
        if (!pathname.startsWith('/wasm/') || !wasmFiles.includes(filename)) return next();
        response.setHeader('Content-Type', filename.endsWith('.wasm') ? 'application/wasm' : 'text/javascript; charset=utf-8');
        response.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        createReadStream(resolve(wasmDirectory, filename)).on('error', next).pipe(response);
      });
    },
    generateBundle(_options, bundle) {
      const assets = Object.keys(bundle).filter((path) => path !== 'sw.js');
      const urls = ['/', '/offline.html', '/manifest.webmanifest', '/icons/app-icon.svg', ...localInferenceFiles, ...assets.map((path) => `/${path}`)];
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: workerSource(urls),
      });
      for (const filename of wasmFiles) {
        this.emitFile({
          type: 'asset',
          fileName: `wasm/${filename}`,
          source: readFileSync(resolve(wasmDirectory, filename)),
        });
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), appShellWorker()],
});
