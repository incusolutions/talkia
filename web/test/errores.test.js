import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RECARGAR_OPENROUTER, cuandoSeRenueva, dolares, explicarError, proximaMedianocheUTC, textoGratis } from '../src/avisos.js';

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

test('el panel de la IA: dólares, hora de renovación y aviso de pocos mensajes', () => {
  assert.equal(dolares(0), '0 dólares');
  assert.equal(dolares(-0.002), '0 dólares'); // saldo un poco negativo: no se muestra negativo
  assert.equal(dolares(0.004), 'menos de 1 centavo');
  assert.equal(dolares(1.5), '1,50 dólares');

  const ahora = new Date(2026, 11, 22, 10, 0); // 10:00 a. m. hora local
  const medianoche = proximaMedianocheUTC(ahora);
  assert.equal(new Date(medianoche).getUTCHours(), 0);
  assert.ok(medianoche > ahora.getTime() && medianoche - ahora.getTime() <= 24 * 3600e3);
  assert.match(cuandoSeRenueva(new Date(2026, 11, 22, 19, 0), ahora), /^hoy a las 7:00 p\.\s?m\.$/);
  assert.match(cuandoSeRenueva(new Date(2026, 11, 23, 7, 0), ahora), /^mañana a las 7:00 a\.\s?m\.$/);

  assert.deepEqual(textoGratis(40), { texto: '40 gratis hoy', nivel: '' });
  assert.deepEqual(textoGratis(5), { texto: 'Quedan 5 gratis hoy', nivel: 'poco' });
  assert.deepEqual(textoGratis(1), { texto: 'Queda 1 gratis hoy', nivel: 'poco' });
  assert.deepEqual(textoGratis(0), { texto: 'Sin mensajes gratis hoy', nivel: 'agotado' });
});
