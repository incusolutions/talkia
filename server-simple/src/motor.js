// Motor de clase: máquina de estados escrita a mano.
// El código decide en qué objetivo va el alumno; el modelo solo responde y reporta.
import { randomUUID } from 'node:crypto';
import {
  ClaseTerminada,
  respuestaRespaldo,
  SesionNoEncontrada,
  cargarFicha,
  mensajesResumen,
  mensajesTurno,
  resumenRespaldo,
} from '@talkia/shared';
import { crearDeepSeek } from './deepseek.js';

const VENCE_MS = 2 * 60 * 60 * 1000; // sesión sin uso

export function crearMotor({ apiKey, baseURL, maxTurnos = 60 }) {
  const deepseek = crearDeepSeek({ apiKey, baseURL });
  const sesiones = new Map();

  function borrarVencidas() {
    const limite = Date.now() - VENCE_MS;
    for (const [id, sesion] of sesiones) if (sesion.ultimoUso < limite) sesiones.delete(id);
  }

  function buscar(sesionId) {
    const sesion = sesiones.get(sesionId);
    if (!sesion) throw new SesionNoEncontrada();
    return sesion;
  }

  async function crearResumen({ ficha, historial, errores }) {
    try {
      const resumen = await deepseek.resumir(mensajesResumen({ ficha, historial, errores }));
      if (resumen) return resumen;
    } catch (error) {
      console.error('Falló el resumen:', error.cause?.message ?? error.message);
    }
    return resumenRespaldo(errores);
  }

  return {
    async crearSesion(claseId) {
      const ficha = await cargarFicha(claseId);
      borrarVencidas();
      const sesionId = randomUUID();
      sesiones.set(sesionId, {
        ficha,
        historial: [],
        indiceObjetivo: 0,
        errores: [],
        nivelAyuda: 0,
        turnos: 0,
        terminado: false,
        ultimoUso: Date.now(),
      });
      return { sesionId, saludo: ficha.saludo_inicial };
    },

    // La capa HTTP garantiza un solo turno a la vez por sesión.
    async turno(sesionId, texto) {
      const sesion = buscar(sesionId);
      if (sesion.terminado) throw new ClaseTerminada();
      sesion.ultimoUso = Date.now();

      // Si DeepSeek no está disponible, esto lanza y la sesión queda intacta.
      const datos = await deepseek.responder(mensajesTurno({ ...sesion, texto }));
      sesion.turnos++;

      if (datos) {
        sesion.historial.push({ rol: 'alumno', texto }, { rol: 'profesor', texto: datos.respuesta });
        if (datos.error) sesion.errores.push(datos.error);
        if (datos.objetivo_cumplido) {
          sesion.indiceObjetivo++;
          sesion.nivelAyuda = 0;
        } else {
          sesion.nivelAyuda = datos.nivel_ayuda;
        }
      }
      const respuesta = datos?.respuesta ?? respuestaRespaldo(sesion.ficha);

      sesion.terminado =
        sesion.indiceObjetivo >= sesion.ficha.objetivos.length || sesion.turnos >= maxTurnos;
      if (!sesion.terminado) return { respuesta, terminado: false };
      return { respuesta, terminado: true, resumen: await crearResumen(sesion) };
    },

    async estado(sesionId) {
      const { ficha, indiceObjetivo, errores, nivelAyuda, turnos } = buscar(sesionId);
      return {
        objetivoActual: ficha.objetivos[indiceObjetivo]?.id ?? null,
        errores,
        nivelAyuda,
        turnos,
      };
    },
  };
}
