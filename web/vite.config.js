import { defineConfig } from 'vite';

export default defineConfig({
  // Puerto fijo: el servidor solo acepta peticiones de esta dirección (ORIGEN_WEB).
  server: { port: 5173, strictPort: true },
  worker: { format: 'es' },
  // Sin esto, Vite recarga la página al descubrirlos a mitad de una clase.
  optimizeDeps: { include: ['onnxruntime-web/wasm', '@diffusionstudio/piper-wasm/build/piper_phonemize.js', '@ricky0123/vad-web'] },
});
