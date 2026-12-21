import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { z } from 'zod';
import {
  ClaseNoEncontrada,
  cargarFicha,
  esquemaRespuesta,
  leerRespuesta,
  listarFichas,
  mensajesResumen,
  mensajesTurno,
  promptTurno,
} from '../src/index.js';

const cafe = await cargarFicha('au-cafe');
const valida = { respuesta: 'Très bien !', objetivo_cumplido: true, error: null, nivel_ayuda: 0 };

async function conFicha(t, nombre, contenido) {
  const carpeta = await mkdtemp(path.join(os.tmpdir(), 'clases-'));
  t.after(() => rm(carpeta, { recursive: true }));
  await writeFile(
    path.join(carpeta, nombre),
    typeof contenido === 'string' ? contenido : JSON.stringify(contenido),
  );
  return carpeta;
}

test('todas las fichas de /clases son válidas', async () => {
  const ids = (await listarFichas()).map((f) => f.id);
  assert.ok(ids.includes('au-cafe'));
});

test('una clase inexistente o con ruta maliciosa no se encuentra', async () => {
  for (const id of ['no-existe', '../package', '', undefined, { a: 1 }]) {
    await assert.rejects(cargarFicha(id), ClaseNoEncontrada);
  }
});

test('una ficha con errores dice cuál es el problema', async (t) => {
  const casos = [
    ['{ roto', /no es un JSON válido/],
    [{ ...cafe, vocabulari: [] }, /vocabulari/],
    [{ ...cafe, objetivos: [cafe.objetivos[0], cafe.objetivos[0]] }, /mismo id/],
    [{ ...cafe, id: 'otra' }, /deben coincidir/],
  ];
  for (const [contenido, mensaje] of casos) {
    const carpeta = await conFicha(t, 'prueba.json', contenido);
    await assert.rejects(cargarFicha('prueba', carpeta), mensaje);
  }
});

test('leerRespuesta acepta JSON válido, con o sin bloque de código', () => {
  const json = JSON.stringify(valida);
  assert.deepEqual(leerRespuesta(json), { ok: true, datos: valida });
  assert.deepEqual(leerRespuesta('```json\n' + json + '\n```'), { ok: true, datos: valida });
});

test('leerRespuesta rechaza sin lanzar', () => {
  const malas = [
    undefined,
    '',
    'Bonjour !',
    'null',
    JSON.stringify({ ...valida, respuesta: '' }),
    JSON.stringify({ ...valida, nivel_ayuda: 4 }),
    JSON.stringify({ ...valida, objetivo_cumplido: 'true' }),
  ];
  for (const mala of malas) assert.equal(leerRespuesta(mala).ok, false, String(mala));
});

test('esquemaRespuesta se puede convertir a JSON Schema (para LangChain)', () => {
  assert.deepEqual(Object.keys(z.toJSONSchema(esquemaRespuesta).properties), Object.keys(valida));
});

test('el prefijo no cambia entre turnos, aunque cambie el objetivo', () => {
  const t1 = mensajesTurno({ ficha: cafe, indiceObjetivo: 0, historial: [], texto: 'Bonjour' });
  const t2 = mensajesTurno({
    ficha: cafe,
    indiceObjetivo: 1,
    nivelAyuda: 1,
    historial: [
      { rol: 'alumno', texto: 'Bonjour' },
      { rol: 'profesor', texto: 'Bonjour !' },
    ],
    texto: 'Un café',
  });
  assert.deepEqual(t2.slice(0, 2), t1.slice(0, 2));
  assert.deepEqual(
    t2.map((m) => m.role),
    ['system', 'assistant', 'user', 'assistant', 'user', 'system'],
  );
  assert.equal(t2.at(-2).content, 'Un café');
  assert.match(t2.at(-1).content, /json/);
});

test('el modelo solo recibe el objetivo actual', () => {
  const prompt = mensajesTurno({ ficha: cafe, indiceObjetivo: 1, historial: [], texto: 'x' })
    .map((m) => m.content)
    .join('\n');
  for (const [i, { meta }] of cafe.objetivos.entries()) assert.equal(prompt.includes(meta), i === 1, meta);
});

test('solo el último objetivo pide despedirse, y fuera de rango falla', () => {
  assert.doesNotMatch(promptTurno(cafe, 0), /despídete/);
  assert.match(promptTurno(cafe, cafe.objetivos.length - 1), /despídete/);
  assert.throws(() => promptTurno(cafe, cafe.objetivos.length), RangeError);
});

test('el resumen incluye errores y conversación', () => {
  const historial = [{ rol: 'alumno', texto: 'Je veux un café' }];
  const con = mensajesResumen({ ficha: cafe, historial, errores: ['usar je voudrais'] })[1].content;
  assert.match(con, /- usar je voudrais/);
  assert.match(con, /Alumno: Je veux un café/);
  assert.match(mensajesResumen({ ficha: cafe, historial, errores: [] })[1].content, /\(ninguno\)/);
});
