// Prueba el servidor completo por HTTP contra un DeepSeek simulado.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import http from 'node:http';
import { test } from 'node:test';
import { RESPUESTA_RESPALDO } from '@talkia/shared';
import { crearApp } from '@talkia/shared/http';
import { crearMotor } from '../src/motor.js';

async function escuchar(t, manejador) {
  const servidor = http.createServer(manejador).listen(0, '127.0.0.1');
  await once(servidor, 'listening');
  t.after(() => {
    servidor.closeAllConnections();
    servidor.close();
  });
  return `http://127.0.0.1:${servidor.address().port}`;
}

const dice = (cambios) =>
  JSON.stringify({ respuesta: 'Oui !', objetivo_cumplido: false, error: null, nivel_ayuda: 0, ...cambios });
const cumple = dice({ objetivo_cumplido: true });

/** respuestas: textos que "dirá" el modelo en orden; un número es un error HTTP. */
async function preparar(t, respuestas, { motor = {}, app = {} } = {}) {
  const recibidas = [];
  const baseURL = await escuchar(t, async (req, res) => {
    let cuerpo = '';
    for await (const parte of req) cuerpo += parte;
    recibidas.push(JSON.parse(cuerpo));
    let r = respuestas.shift();
    if (typeof r === 'function') r = await r();
    res.writeHead(typeof r === 'number' ? r : 200, { 'content-type': 'application/json' });
    res.end(
      JSON.stringify(
        typeof r === 'number' ? { error: { message: 'fallo' } } : { choices: [{ message: { content: r } }] },
      ),
    );
  });
  const url = await escuchar(
    t,
    crearApp(crearMotor({ apiKey: 'prueba', baseURL, ...motor }), {
      desarrollo: true,
      registrar() {},
      ...app,
    }),
  );
  const pedir = async (ruta, body) => {
    const r = await fetch(url + ruta, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'content-type': 'application/json' },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });
    return { status: r.status, ...(await r.json()) };
  };
  const { sesionId, saludo } = await pedir('/api/sesiones', { claseId: 'au-cafe' });
  return {
    recibidas,
    pedir,
    saludo,
    decir: (texto) => pedir(`/api/sesiones/${sesionId}/turnos`, { texto }),
    estado: () => pedir(`/api/sesiones/${sesionId}/estado`),
  };
}

test('clase completa: avanza, anota errores y termina con resumen', async (t) => {
  const c = await preparar(t, [
    cumple,
    dice({ nivel_ayuda: 1 }),
    dice({ objetivo_cumplido: true, error: 'usar je voudrais', nivel_ayuda: 1 }),
    cumple,
    cumple,
    cumple,
    'Muy bien hecho.',
  ]);
  assert.match(c.saludo, /^Bonjour/);

  assert.deepEqual(await c.decir('Bonjour'), { status: 200, respuesta: 'Oui !', terminado: false });
  await c.decir('No entiendo');
  assert.deepEqual(await c.estado(), {
    status: 200, objetivoActual: 'bebida', errores: [], nivelAyuda: 1, turnos: 2,
  });
  await c.decir('Je veux un café');
  assert.deepEqual(await c.estado(), {
    status: 200, objetivoActual: 'comida', errores: ['usar je voudrais'], nivelAyuda: 0, turnos: 3,
  });
  await c.decir('Un croissant');
  await c.decir("C'est combien ?");
  assert.deepEqual(await c.decir("L'addition"), {
    status: 200, respuesta: 'Oui !', terminado: true, resumen: 'Muy bien hecho.',
  });
  assert.equal((await c.estado()).objetivoActual, null);
  assert.equal((await c.decir('Merci')).status, 409);

  const [turno, resumen] = [c.recibidas[0], c.recibidas.at(-1)];
  assert.equal(turno.model, 'deepseek-flash');
  assert.deepEqual(turno.thinking, { type: 'disabled' });
  assert.deepEqual(turno.response_format, { type: 'json_object' });
  assert.equal(resumen.response_format, undefined);
  assert.match(resumen.messages[1].content, /usar je voudrais/);
});

test('reintenta una vez si el JSON viene vacío o mal', async (t) => {
  const c = await preparar(t, ['   ', cumple]);
  assert.equal((await c.decir('Bonjour')).respuesta, 'Oui !');
  assert.equal((await c.estado()).objetivoActual, 'bebida');
});

test('si el JSON falla dos veces usa la frase de respaldo y no avanza', async (t) => {
  const c = await preparar(t, ['mal', 'mal', cumple]);
  assert.equal((await c.decir('Bonjour')).respuesta, RESPUESTA_RESPALDO);
  assert.equal((await c.estado()).objetivoActual, 'saludar');
  await c.decir('Bonjour');
  assert.equal(c.recibidas.at(-1).messages.filter((m) => m.role === 'user').length, 1);
});

test('si DeepSeek rechaza la petición da 502 y la sesión queda intacta', async (t) => {
  const c = await preparar(t, [401, cumple]);
  assert.equal((await c.decir('Bonjour')).status, 502);
  assert.equal((await c.estado()).turnos, 0);
  assert.equal((await c.decir('Bonjour')).status, 200);
});

test('al llegar al máximo de turnos termina, aunque falle el resumen', async (t) => {
  const c = await preparar(t, [dice({ error: 'falta artículo' }), 400], { motor: { maxTurnos: 1 } });
  const r = await c.decir('Café');
  assert.equal(r.terminado, true);
  assert.match(r.resumen, /falta artículo/);
});

test('rechaza un segundo turno mientras procesa el primero', async (t) => {
  const llego = Promise.withResolvers();
  const soltar = Promise.withResolvers();
  const c = await preparar(t, [
    async () => {
      llego.resolve();
      await soltar.promise;
      return cumple;
    },
  ]);
  const primero = c.decir('Bonjour');
  await llego.promise;
  assert.equal((await c.decir('Bonsoir')).status, 409);
  soltar.resolve();
  assert.equal((await primero).status, 200);
});

test('peticiones no válidas', async (t) => {
  const c = await preparar(t, []);
  assert.equal((await c.pedir('/api/sesiones', { claseId: '../package' })).status, 404);
  assert.equal((await c.pedir('/api/sesiones', {})).status, 400);
  assert.equal((await c.pedir('/api/sesiones', '{ roto')).status, 400);
  assert.equal((await c.decir('   ')).status, 400);
  assert.equal((await c.decir('a'.repeat(501))).status, 400);
  assert.equal((await c.pedir('/api/sesiones/nada/turnos', { texto: 'x' })).status, 404);
  assert.equal((await c.pedir('/api/sesiones/nada/estado')).status, 404);
  assert.equal(c.recibidas.length, 0);
});

test('limita peticiones por IP y oculta el estado en producción', async (t) => {
  const c = await preparar(t, [], { app: { peticionesPorMinuto: 2, desarrollo: false } });
  assert.equal((await c.estado()).status, 404);
  assert.equal((await c.decir('')).status, 400);
  assert.equal((await c.decir('')).status, 429);
});
