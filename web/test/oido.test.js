import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { ARCHIVOS_ONNX, ARCHIVOS_VAD, tienePalabras } from '../src/oido.js';

test('descarta transcripciones sin palabras', () => {
  for (const ruido of ['', ' ', '...', '¿?']) assert.equal(tienePalabras(ruido), false);
  for (const habla of ['Oui.', 'Sí', '2']) assert.equal(tienePalabras(habla), true);
});

test('los archivos del detector son de la misma versión que la instalada', async () => {
  const { packages } = JSON.parse(await readFile(new URL('../../package-lock.json', import.meta.url), 'utf8'));
  const vad = 'node_modules/@ricky0123/vad-web';
  const onnx = packages[`${vad}/node_modules/onnxruntime-web`] ?? packages['node_modules/onnxruntime-web'];
  assert.ok(ARCHIVOS_VAD.includes(`@${packages[vad].version}/`));
  assert.ok(ARCHIVOS_ONNX.includes(`@${onnx.version}/`));
});
