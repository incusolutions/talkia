// Contrato HTTP, idéntico en los dos servidores. Cada uno aporta solo su motor:
//   ia                              → { proveedor, nombre, modelo, modelos, conectar }
//   crearSesion({ claseId } | { ficha }, { apiKey, modelo }) → { sesionId, saludo }
//   crearFicha({ descripcion, idioma, nivel, modelo }, { apiKey }) → { ficha, modelo } (no se guarda)
//
// modelo: el que eligió la persona en la página, uno de ia.modelos (si no, error 400).
//   turno(sesionId, texto, { apiKey }) → { respuesta, terminado, resumen? }
//   estado(sesionId)                → { objetivoActual, errores, nivelAyuda, turnos, modelo }
//
// apiKey llega en la cabecera "Authorization: Bearer …" cuando la persona conectó su
// cuenta de OpenRouter en la página. Se usa para esa petición: no se guarda ni se registra.
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import dotenv from 'dotenv';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { ErrorClase } from './errores.js';
import { esquemaFicha, esquemaModeloElegido, esquemaPedidoFicha } from './esquemas.js';
import { configurarIA } from './modelo.js';

// Una clase de /clases, o una situación creada por la persona (vive en su navegador).
const esquemaCrear = z.union([
  z.object({ claseId: z.string(), modelo: esquemaModeloElegido }),
  z.object({ ficha: esquemaFicha, modelo: esquemaModeloElegido }),
]);
const esquemaTurno = z.object({ texto: z.string().trim().min(1).max(500) });
const esquemaKey = z.string().regex(/^[\w.-]{20,300}$/);

/** La key de la persona, si mandó una. Una cabecera rara se rechaza en vez de reenviarse. */
function leerKey(req) {
  const valor = req.get('authorization');
  if (!valor) return undefined;
  const key = valor.replace(/^Bearer\s+/i, '');
  if (!esquemaKey.safeParse(key).success) throw new ErrorClase(400, 'La key enviada no tiene un formato válido');
  return key;
}

function validar(esquema, cuerpo, mensaje) {
  const resultado = esquema.safeParse(cuerpo);
  if (!resultado.success) throw new ErrorClase(400, mensaje);
  return resultado.data;
}

export function crearApp(motor, opciones = {}) {
  const {
    origenWeb = 'http://localhost:5173',
    peticionesPorMinuto = 40,
    registrar = console.log,
  } = opciones;

  const app = express();
  app.disable('x-powered-by');
  // Detrás de Nginx todas las peticiones llegan desde 127.0.0.1; la IP real viene en
  // X-Forwarded-For. Solo se cree esa cabecera si la puso alguien de la misma máquina.
  app.set('trust proxy', 'loopback');
  app.use(cors({ origin: origenWeb }));

  // Cuenta solo lo que crea sesiones o gasta tokens, no las consultas de estado.
  app.use(
    '/api',
    rateLimit({
      windowMs: 60_000,
      limit: peticionesPorMinuto,
      standardHeaders: true,
      legacyHeaders: false,
      skip: (req) => req.method !== 'POST',
      message: { error: 'Demasiadas peticiones. Espera un minuto.' },
    }),
  );
  app.use(express.json({ limit: '32kb' })); // una ficha completa cabe de sobra

  // Qué IA usa el servidor y si cada persona debe conectar su cuenta. Nunca la key.
  app.get('/api/config', (req, res) => res.json(motor.ia));

  app.post('/api/sesiones', async (req, res) => {
    const resultado = esquemaCrear.safeParse(req.body);
    if (!resultado.success) {
      const motivo = req.body?.ficha ? `La situación tiene errores:\n${z.prettifyError(resultado.error)}` : 'Falta claseId';
      throw new ErrorClase(400, motivo);
    }
    const { modelo, ...origen } = resultado.data;
    res.status(201).json(await motor.crearSesion(origen, { apiKey: leerKey(req), modelo }));
  });

  // Crea una situación con la IA. La página la muestra para editarla y la guarda ella.
  app.post('/api/situaciones', async (req, res) => {
    const resultado = esquemaPedidoFicha.safeParse(req.body);
    if (!resultado.success) throw new ErrorClase(400, z.prettifyError(resultado.error));
    const inicio = performance.now();
    const { ficha, modelo } = await motor.crearFicha(resultado.data, { apiKey: leerKey(req) });
    registrar(`situación creada en ${Math.round(performance.now() - inicio)} ms${modelo ? `, ${modelo}` : ''}`);
    res.status(201).json({ ficha, modelo });
  });

  // Un turno a la vez por sesión: dos en paralelo mezclarían el estado.
  const ocupadas = new Set();

  app.post('/api/sesiones/:id/turnos', async (req, res) => {
    const { id } = req.params;
    const { texto } = validar(esquemaTurno, req.body, 'texto debe tener entre 1 y 500 caracteres');
    if (ocupadas.has(id)) throw new ErrorClase(409, 'El turno anterior todavía se está procesando');

    ocupadas.add(id);
    const inicio = performance.now();
    try {
      const resultado = await motor.turno(id, texto, { apiKey: leerKey(req) });
      const { modelo } = await motor.estado(id);
      registrar(
        `turno ${Math.round(performance.now() - inicio)} ms` +
          (modelo ? `, ${modelo}` : '') +
          (resultado.terminado ? ' (con resumen)' : ''),
      );
      res.json(resultado);
    } finally {
      ocupadas.delete(id);
    }
  });

  // La página lo usa para marcar los objetivos cumplidos. Solo lo puede pedir quien
  // conoce el id de la sesión (un UUID aleatorio que se le dio al crearla).
  app.get('/api/sesiones/:id/estado', async (req, res) => {
    res.json(await motor.estado(req.params.id));
  });

  app.use((req, res) => res.status(404).json({ error: 'Ruta no encontrada' }));

  // Express reconoce este manejador por sus 4 parámetros
  app.use((error, req, res, next) => {
    if (error instanceof ErrorClase) {
      if (error.status >= 500) console.error(error.message, '-', error.cause?.message ?? '');
      return res.status(error.status).json({ error: error.message, ...error.detalle });
    }
    // Errores de express.json(): JSON mal formado o cuerpo muy grande
    if (error.expose && error.status < 500) {
      return res.status(error.status).json({ error: 'Petición no válida' });
    }
    console.error(error);
    return res.status(500).json({ error: 'Error interno del servidor' });
  });

  return app;
}

function enteroPositivo(nombre, porDefecto) {
  const valor = process.env[nombre];
  if (!valor) return porDefecto;
  const numero = Number(valor);
  if (!Number.isInteger(numero) || numero < 1) throw new Error(`${nombre} debe ser un entero positivo`);
  return numero;
}

/** Lee el .env de la raíz, crea el motor y escucha solo en esta máquina. */
export function iniciarServidor({ nombre, puerto, crearMotor }) {
  dotenv.config({ path: fileURLToPath(new URL('../../.env', import.meta.url)), quiet: true });

  let ia;
  try {
    ia = configurarIA(process.env);
  } catch (error) {
    console.error(`${error.message}. Revisa el .env (ver .env.example).`);
    process.exit(1);
  }

  const motor = crearMotor({ ia, maxTurnos: enteroPositivo('MAX_TURNOS', 60) });
  const app = crearApp(motor, {
    origenWeb: process.env.ORIGEN_WEB || undefined,
    peticionesPorMinuto: enteroPositivo('PETICIONES_POR_MINUTO', 40),
  });
  puerto = enteroPositivo('PUERTO', puerto); // por si el VPS ya usa el 3001
  app.listen(puerto, '127.0.0.1', (error) => {
    if (error) throw error;
    console.log(`${nombre} en http://localhost:${puerto}`);
    console.log(
      `IA: ${ia.nombre}, modelo ${ia.modelos.join(' → ')}. ` +
        (ia.conectar ? 'Sin key en el .env: cada persona conecta su cuenta en la página.' : 'Key del .env.'),
    );
  });
}
