import assert from 'node:assert/strict';
import { test } from 'node:test';

// localStorage de mentira: estas pruebas corren en Node, no en el navegador.
const guardado = new Map();
globalThis.localStorage = { getItem: (k) => guardado.get(k) ?? null, setItem: (k, v) => guardado.set(k, v) };
const { borrarSituacion, guardarSituacion, leerSituaciones, revisarFicha } = await import('../src/situaciones.js');

const ficha = {
  id: 'propia-1a2b3c4d', titulo: 'Entretien', idioma: 'fr', nivel: 'B1', rol_profesor: 'Jefa de equipo en París.',
  rol_alumno: 'Candidata', saludo_inicial: 'Bonjour ! Parlez-moi de vous.',
  objetivos: [{ id: 'presentarse', meta: 'Presentarte', frases: ["Je m'appelle Ana"] }], vocabulario: ['un entretien'],
};

test('los errores dicen qué campo del editor corregir', () => {
  const { ok, motivo } = revisarFicha({ ...ficha, saludo_inicial: '  ', rol_alumno: undefined, objetivos: [] });
  assert.equal(ok, false);
  assert.match(motivo, /^Tu papel: falta$/m);
  assert.match(motivo, /^Lo primero que dice: falta$/m);
  assert.match(motivo, /^Objetivos: agrega al menos 1$/m);
  assert.match(revisarFicha({ ...ficha, objetivos: [{ id: 'a', meta: 'x', frases: [] }] }).motivo, /Objetivo 1, frases: agrega al menos 1/);
});

test('guarda, reemplaza por id, borra e ignora lo que esté roto', () => {
  guardarSituacion(ficha);
  guardarSituacion({ ...ficha, titulo: 'Otro título' });
  assert.deepEqual(leerSituaciones().map((f) => f.titulo), ['Otro título']);
  localStorage.setItem('situaciones', JSON.stringify([...leerSituaciones(), { id: 'rota' }]));
  assert.equal(leerSituaciones().length, 1);
  borrarSituacion(ficha.id);
  assert.deepEqual(leerSituaciones(), []);
  localStorage.setItem('situaciones', '{ no es json');
  assert.deepEqual(leerSituaciones(), []);
});
