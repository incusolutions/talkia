import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RECARGAR_OPENROUTER, explicarError } from '../src/avisos.js';

// Como el ErrorApi de api.js: status, mensaje y el detalle que manda el servidor.
const ErrorApi = class extends Error {
  constructor(status, mensaje, detalle) {
    super(mensaje);
    Object.assign(this, { status, detalle });
  }
};

test('un error común se muestra tal cual', () => {
  assert.deepEqual(explicarError(new ErrorApi(502, 'El profesor no está disponible')), { texto: 'El profesor no está disponible' });
});

test('sin mensajes gratis: dice cuándo vuelven (hora local) y cómo recargar', () => {
  const ahora = new Date(2026, 11, 22, 10, 0); // 22 dic, 10:00 en el reloj de la persona
  const manana = new Date(2026, 11, 23, 7, 0);
  const error = new ErrorApi(429, 'Ya usaste…', { codigo: 'sin-gratis-hoy', limite: 50, reinicio: manana.getTime() });
  const { texto, enlace } = explicarError(error, ahora);
  assert.match(texto, /tus 50 mensajes gratis de hoy/);
  assert.match(texto, /mañana a las 7:00/);
  assert.match(texto, /recarga crédito/);
  assert.equal(enlace.url, RECARGAR_OPENROUTER);

  const mismoDia = new Date(2026, 11, 22, 19, 0);
  const tarde = explicarError(new ErrorApi(429, '', { codigo: 'sin-gratis-hoy', reinicio: mismoDia.getTime() }), ahora);
  assert.match(tarde.texto, /hoy a las 7:00 p. m./);
});
