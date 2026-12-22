// Prueba el servidor completo por HTTP contra una IA simulada (DeepSeek u OpenRouter).
import assert from 'node:assert/strict';
import { once } from 'node:events';
import http from 'node:http';
import { test } from 'node:test';
import { IDIOMAS, configurarIA } from '@talkia/shared';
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

/**
 * respuestas: textos que "dirá" el modelo en orden; un número es un error HTTP.
 * env: el .env simulado (por defecto, DeepSeek con key). key: la que manda la página.
 */
async function preparar(t, respuestas, { motor = {}, app = {}, env = { DEEPSEEK_API_KEY: 'prueba' }, key } = {}) {
  const recibidas = [];
  const llaves = []; // cabecera Authorization que recibió la IA en cada llamada
  const baseURL = await escuchar(t, async (req, res) => {
    let cuerpo = '';
    for await (const parte of req) cuerpo += parte;
    recibidas.push(JSON.parse(cuerpo));
    llaves.push(req.headers.authorization);
    let r = respuestas.shift();
    if (typeof r === 'function') r = await r();
    if (r?.status) {
      // { status, error }: un error con el cuerpo exacto que daría el proveedor
      res.writeHead(r.status, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ error: r.error }));
    }
    res.writeHead(typeof r === 'number' ? r : 200, { 'content-type': 'application/json' });
    res.end(
      JSON.stringify(
        typeof r === 'number' ? { error: { message: 'fallo' } } : { model: 'prueba-modelo', choices: [{ message: { content: r } }] },
      ),
    );
  });
  const url = await escuchar(
    t,
    crearApp(crearMotor({ ia: configurarIA({ ...env, IA_URL: baseURL }), ...motor }), {
      registrar() {},
      ...app,
    }),
  );
  const pedir = async (ruta, body) => {
    const r = await fetch(url + ruta, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'content-type': 'application/json', ...(key && { authorization: `Bearer ${key}` }) },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });
    return { status: r.status, ...(await r.json()) };
  };
  const { sesionId, saludo } = await pedir('/api/sesiones', { claseId: 'au-cafe' });
  return {
    recibidas,
    llaves,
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
    status: 200, objetivoActual: 'bebida', errores: [], nivelAyuda: 1, turnos: 2, modelo: 'prueba-modelo',
  });
  await c.decir('Je veux un café');
  assert.deepEqual(await c.estado(), {
    status: 200, objetivoActual: 'comida', errores: ['usar je voudrais'], nivelAyuda: 0, turnos: 3, modelo: 'prueba-modelo',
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
  assert.equal((await c.decir('Bonjour')).respuesta, IDIOMAS.fr.respaldo);
  assert.equal((await c.estado()).objetivoActual, 'saludar');
  await c.decir('Bonjour');
  assert.equal(c.recibidas.at(-1).messages.filter((m) => m.role === 'user').length, 1);
});

test('si la IA falla da 502 y la sesión queda intacta', async (t) => {
  // El SDK reintenta una vez los errores 5xx y 429 (REINTENTOS_RED): por eso van dos.
  const c = await preparar(t, [500, 500, cumple]);
  assert.equal((await c.decir('Bonjour')).status, 502);
  assert.equal((await c.estado()).turnos, 0);
  assert.equal((await c.decir('Bonjour')).status, 200);
});

test('key rechazada, sin crédito o límite alcanzado: lo dice claro', async (t) => {
  const c = await preparar(t, [401, 402, 429, 429]);
  const [rechazada, sinCredito, limite] = [await c.decir('a'), await c.decir('b'), await c.decir('c')];
  assert.equal(rechazada.status, 401);
  assert.match(rechazada.error, /conectar/);
  assert.equal(sinCredito.status, 402);
  assert.match(sinCredito.error, /:free/);
  assert.equal(limite.status, 429);
  assert.match(limite.error, /límite/);
  assert.equal((await c.estado()).turnos, 0);
});

test('distingue el límite diario del modelo gratis saturado', async (t) => {
  // Cuerpo real de OpenRouter (2026-12-21) cuando el proveedor gratis está saturado para todos.
  const saturado = {
    status: 429,
    error: {
      message: 'Provider returned error',
      code: 429,
      metadata: { raw: 'google/gemma-4-31b-it:free is temporarily rate-limited upstream.', limit_source: 'upstream_provider_shared_pool' },
    },
  };
  const c = await preparar(t, [saturado, saturado, 429, 429]); // el SDK reintenta una vez cada 429
  const r = await c.decir('a');
  assert.equal(r.status, 429);
  assert.match(r.error, /saturados/);
  assert.match((await c.decir('b')).error, /límite de mensajes/);
});

test('sin mensajes gratis hoy: dice que se renuevan mañana y cuándo', async (t) => {
  // Así responde OpenRouter al pasar el límite diario de modelos ":free" (docs, 2026-12-22).
  const sinGratis = {
    status: 429,
    error: {
      message: 'Rate limit exceeded: free-models-per-day. Add 10 credits to unlock 1000 free model requests per day',
      code: 429,
      metadata: { headers: { 'X-RateLimit-Limit': '50', 'X-RateLimit-Remaining': '0', 'X-RateLimit-Reset': '1766448000000' } },
    },
  };
  const c = await preparar(t, [sinGratis, sinGratis]); // el SDK reintenta una vez cada 429
  const r = await c.decir('a');
  assert.equal(r.status, 429);
  assert.match(r.error, /50 mensajes gratis de hoy/);
  assert.equal(r.codigo, 'sin-gratis-hoy');
  assert.equal(r.limite, 50);
  assert.equal(r.reinicio, 1766448000000);
  assert.equal((await c.estado()).turnos, 0);
});

test('OpenRouter sin key en el .env: cada persona conecta la suya', async (t) => {
  const env = {}; // sin ninguna key: OpenRouter y conectar
  const sinKey = await preparar(t, [], { env });
  assert.deepEqual(await sinKey.pedir('/api/config'), {
    status: 200,
    proveedor: 'openrouter',
    nombre: 'OpenRouter',
    modelo: 'nvidia/nemotron-3.5-super-vl:free',
    modelos: ['nvidia/nemotron-3.5-super-vl:free', 'google/gemma-4-31b-it:free', 'google/gemma-4-26b-a4b-it:free'],
    conectar: true,
  });
  const r = await sinKey.pedir('/api/sesiones', { claseId: 'au-cafe' });
  assert.equal(r.status, 401);
  assert.match(r.error, /Conecta tu cuenta/);

  const key = 'sk-or-v1-' + 'a'.repeat(40);
  const c = await preparar(t, [cumple, 'Bien.'], { env, key });
  assert.equal((await c.decir('Bonjour')).status, 200);
  assert.deepEqual(c.llaves, [`Bearer ${key}`]); // la key de la persona llegó a la IA
  const [turno] = c.recibidas;
  assert.equal(turno.model, 'nvidia/nemotron-3.5-super-vl:free');
  assert.ok(turno.models.every((m) => m.endsWith(':free')), 'solo modelos gratis de respaldo');
  assert.deepEqual(turno.reasoning, { enabled: false });
  assert.equal((await c.pedir('/api/config')).conectar, true); // la config nunca muestra la key
});

test('la key del .env manda sobre la de la página, y una key rara se rechaza', async (t) => {
  const c = await preparar(t, [cumple], { env: { OPENROUTER_API_KEY: 'sk-or-del-env-123456789012' }, key: 'sk-or-de-la-pagina-1234567890' });
  assert.equal((await c.pedir('/api/config')).conectar, false);
  await c.decir('Bonjour');
  assert.deepEqual(c.llaves, ['Bearer sk-or-del-env-123456789012']);

  const rara = await preparar(t, [], { key: 'no vale <script>' });
  assert.equal((await rara.decir('Bonjour')).status, 400);
});

test('si el resumen viene vacío, lo pide una vez más', async (t) => {
  const c = await preparar(t, [cumple, cumple, cumple, cumple, cumple, '', 'Muy bien hecho.']);
  for (const texto of ['Bonjour', 'Un café', 'Un croissant', "C'est combien ?"]) await c.decir(texto);
  const r = await c.decir("L'addition");
  assert.equal(r.resumen, 'Muy bien hecho.');
  assert.equal(c.recibidas.length, 7);
});

test('al llegar al máximo de turnos termina, aunque falle el resumen', async (t) => {
  const c = await preparar(t, [dice({ error: 'falta artículo' }), 400], { motor: { maxTurnos: 1 } });
  const r = await c.decir('Café');
  assert.equal(r.terminado, true);
  assert.match(r.resumen, /falta artículo/);
});

/** Una promesa con su resolve a mano (como Promise.withResolvers, que Node 20 no tiene). */
function promesaAbierta() {
  let resolve;
  const promise = new Promise((r) => (resolve = r));
  return { promise, resolve };
}

test('rechaza un segundo turno mientras procesa el primero', async (t) => {
  const llego = promesaAbierta();
  const soltar = promesaAbierta();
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

test('limita peticiones por IP', async (t) => {
  const c = await preparar(t, [], { app: { peticionesPorMinuto: 2 } });
  assert.equal((await c.estado()).status, 200); // consultar el estado no cuenta
  assert.equal((await c.decir('')).status, 400);
  assert.equal((await c.decir('')).status, 429);
});

const creada = {
  titulo: 'Entretien chez Datacorp',
  nombre_profesor: 'Claire',
  rol_profesor: 'Responsable de RR. HH. de una empresa de software en París. Amable y directa.',
  rol_alumno: 'Desarrollador que busca trabajo',
  saludo_inicial: 'Bonjour, merci d’être venu. Vous pouvez vous présenter ?',
  objetivos: [
    { id: 'presentarse', meta: 'Presentarte', frases: ['Je m’appelle Ana, je suis développeuse'] },
    { id: 'experiencia', meta: 'Hablar de tu experiencia', frases: ['J’ai trois ans d’expérience en JavaScript'] },
    { id: 'preguntar', meta: 'Hacer una pregunta sobre el puesto', frases: ['Le télétravail est possible ?'] },
  ],
  vocabulario: ['un entretien', 'l’expérience', 'le télétravail', 'une équipe'],
};
const pedido = { descripcion: 'Una entrevista de trabajo como developer en París', idioma: 'fr', nivel: 'B1' };

test('crea una situación con la IA y se puede practicar', async (t) => {
  const c = await preparar(t, [JSON.stringify(creada), cumple]);
  const r = await c.pedir('/api/situaciones', pedido);
  assert.equal(r.status, 201);
  assert.match(r.ficha.id, /^propia-[0-9a-f]{8}$/);
  assert.equal(r.ficha.idioma, 'fr');
  assert.equal(r.ficha.nivel, 'B1');
  assert.equal(r.ficha.titulo, creada.titulo);
  assert.equal(r.modelo, 'prueba-modelo'); // qué modelo la creó
  const [prompt] = c.recibidas;
  assert.match(prompt.messages[0].content, /practique francés hablado/);
  assert.match(prompt.messages[0].content, /nivel B1/);
  assert.match(prompt.messages[1].content, /entrevista de trabajo/);
  assert.deepEqual(prompt.response_format, { type: 'json_object' });

  // La página manda la ficha completa para practicarla.
  const sesion = await c.pedir('/api/sesiones', { ficha: r.ficha });
  assert.equal(sesion.status, 201);
  assert.equal(sesion.saludo, creada.saludo_inicial);
  const turno = await c.pedir(`/api/sesiones/${sesion.sesionId}/turnos`, { texto: 'Je m’appelle Ana' });
  assert.equal(turno.status, 200);
  assert.match(c.recibidas[1].messages[0].content, /te llamas Claire/);
});

test('si la ficha viene mal, le muestra los errores a la IA y reintenta una vez', async (t) => {
  const sinObjetivos = JSON.stringify({ ...creada, objetivos: [] });
  const c = await preparar(t, [sinObjetivos, JSON.stringify(creada)]);
  assert.equal((await c.pedir('/api/situaciones', pedido)).status, 201);
  assert.match(c.recibidas[1].messages.at(-1).content, /La ficha tiene errores/);

  const d = await preparar(t, ['no es json', sinObjetivos]);
  const r = await d.pedir('/api/situaciones', pedido);
  assert.equal(r.status, 502);
  assert.match(r.error, /no logró armar la situación/);
});

test('rechaza pedidos y fichas no válidos', async (t) => {
  const c = await preparar(t, []);
  assert.equal((await c.pedir('/api/situaciones', { ...pedido, descripcion: 'café' })).status, 400);
  assert.equal((await c.pedir('/api/situaciones', { ...pedido, idioma: 'de' })).status, 400);
  const mala = await c.pedir('/api/sesiones', { ficha: { ...creada, id: 'propia-1', idioma: 'fr', nivel: 'Z9' } });
  assert.equal(mala.status, 400);
  assert.match(mala.error, /La situación tiene errores/);
  assert.equal(c.recibidas.length, 0);
});

test('la persona elige el modelo: va primero y los demás quedan de respaldo', async (t) => {
  const env = { OPENROUTER_API_KEY: 'sk-or-del-env-123456789012', MODELO: 'uno:free,dos:free,tres:free' };
  const c = await preparar(t, [cumple, cumple, JSON.stringify(creada)], { env });
  assert.deepEqual((await c.pedir('/api/config')).modelos, ['uno:free', 'dos:free', 'tres:free']);

  const sesion = await c.pedir('/api/sesiones', { claseId: 'au-cafe', modelo: 'dos:free' });
  assert.equal(sesion.status, 201);
  const turno = (texto) => c.pedir(`/api/sesiones/${sesion.sesionId}/turnos`, { texto });
  await turno('Bonjour');
  await turno('Un café');
  for (const r of c.recibidas) {
    assert.equal(r.model, 'dos:free');
    assert.deepEqual(r.models, ['dos:free', 'uno:free', 'tres:free']);
  }
  // Crear una situación también usa el elegido.
  assert.equal((await c.pedir('/api/situaciones', { ...pedido, modelo: 'tres:free' })).status, 201);
  assert.equal(c.recibidas[2].model, 'tres:free');

  // Uno que no está en la lista del servidor (por ejemplo, uno de pago) se rechaza sin llamar a la IA.
  const caro = await c.pedir('/api/sesiones', { claseId: 'au-cafe', modelo: 'openai/gpt-6-luna-pro' });
  assert.equal(caro.status, 400);
  assert.match(caro.error, /no está disponible/);
  assert.equal((await c.pedir('/api/situaciones', { ...pedido, modelo: 'otro' })).status, 400);
  assert.equal(c.recibidas.length, 3);
});

test('detrás de Nginx, el límite cuenta a cada persona por su IP real', async (t) => {
  const motor = crearMotor({ ia: configurarIA({ DEEPSEEK_API_KEY: 'prueba' }) });
  const url = await escuchar(t, crearApp(motor, { registrar() {}, peticionesPorMinuto: 2 }));
  // Crear una sesión no llama a la IA; solo cuenta para el límite (cuentan los POST).
  const crear = (ip) =>
    fetch(`${url}/api/sesiones`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'X-Forwarded-For': ip },
      body: JSON.stringify({ claseId: 'au-cafe' }),
    }).then((r) => r.status);
  assert.equal(await crear('203.0.113.1'), 201);
  assert.equal(await crear('203.0.113.1'), 201);
  assert.equal(await crear('203.0.113.1'), 429); // la misma persona se pasó
  assert.equal(await crear('203.0.113.2'), 201); // otra persona no se ve afectada
});
