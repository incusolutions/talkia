// Motor de clase: máquina de estados escrita a mano.
// El código decide en qué objetivo va el alumno; el modelo solo responde y reporta.
import { randomUUID } from 'node:crypto';
import {
  ClaseTerminada,
  ErrorClase,
  FaltaConectar,
  respuestaRespaldo,
  SesionNoEncontrada,
  cargarFicha,
  mensajesCrearFicha,
  mensajesResumen,
  mensajesTurno,
  resumenRespaldo,
} from '@talkia/shared';
import { crearIA } from './ia.js';

const VENCE_MS = 2 * 60 * 60 * 1000; // sesión sin uso

/** ia: lo que devuelve configurarIA() (qué proveedor, modelo y key del .env). */
export function crearMotor({ ia, maxTurnos = 60 }) {
  const modelo = crearIA(ia);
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

  /** El modelo que eligió la persona tiene que estar en la lista del servidor. */
  function revisarElegido(elegido) {
    if (elegido && !ia.modelos.includes(elegido)) {
      throw new ErrorClase(400, 'Ese modelo no está disponible en este servidor. Elige otro en el panel de la IA.');
    }
    return elegido ?? null;
  }

  async function crearResumen({ ficha, historial, errores, elegido }, apiKey) {
    try {
      const resumen = await modelo.resumir(mensajesResumen({ ficha, historial, errores }), apiKey, elegido);
      if (resumen) return resumen;
    } catch (error) {
      console.error('Falló el resumen:', error.cause?.message ?? error.message);
    }
    return resumenRespaldo(errores);
  }

  return {
    /** Lo que la página necesita saber. Nunca incluye la key. */
    // modelos: entre cuáles puede elegir la persona (el primero es el de siempre).
    ia: { proveedor: ia.proveedor, nombre: ia.nombre, modelo: ia.modelos[0], modelos: ia.modelos, conectar: ia.conectar },

    // apiKey: la de la persona, si conectó su cuenta en la página. No se guarda en la sesión.
    /**
     * Desde una ficha de /clases (claseId) o desde una que trae la página (ficha,
     * ya validada): las situaciones que crea cada persona viven en su navegador.
     */
    async crearSesion({ claseId, ficha: propia }, { apiKey, modelo: elegido } = {}) {
      if (ia.conectar && !apiKey) throw new FaltaConectar();
      elegido = revisarElegido(elegido);
      const ficha = propia ?? (await cargarFicha(claseId));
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
        elegido, // el modelo que eligió la persona, para toda la llamada
        ultimoUso: Date.now(),
      });
      return { sesionId, saludo: ficha.saludo_inicial };
    },

    // La capa HTTP garantiza un solo turno a la vez por sesión.
    async turno(sesionId, texto, { apiKey } = {}) {
      if (ia.conectar && !apiKey) throw new FaltaConectar();
      const sesion = buscar(sesionId);
      if (sesion.terminado) throw new ClaseTerminada();
      sesion.ultimoUso = Date.now();

      // Si la IA no está disponible, esto lanza y la sesión queda intacta.
      const { datos, modelo: usado } = await modelo.responder(mensajesTurno({ ...sesion, texto }), apiKey, sesion.elegido);
      sesion.modelo = usado;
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
      return { respuesta, terminado: true, resumen: await crearResumen(sesion, apiKey) };
    },

    /** Crea una situación nueva con la IA a partir de lo que pide la persona. No la guarda. → { ficha, modelo } */
    async crearFicha({ descripcion, idioma, nivel, modelo: elegido }, { apiKey } = {}) {
      if (ia.conectar && !apiKey) throw new FaltaConectar();
      elegido = revisarElegido(elegido);
      const { datos: creada, modelo: usado } = await modelo.crearFicha(
        mensajesCrearFicha({ descripcion, idioma, nivel }),
        apiKey,
        elegido,
      );
      if (!creada) {
        throw new ErrorClase(502, 'La IA no logró armar la situación. Intenta de nuevo o descríbela con otras palabras.');
      }
      const { titulo, ...resto } = creada;
      return { ficha: { id: `propia-${randomUUID().slice(0, 8)}`, titulo, idioma, nivel, ...resto }, modelo: usado };
    },

    async estado(sesionId) {
      const { ficha, indiceObjetivo, errores, nivelAyuda, turnos, modelo } = buscar(sesionId);
      return {
        objetivoActual: ficha.objetivos[indiceObjetivo]?.id ?? null,
        errores,
        nivelAyuda,
        turnos,
        modelo: modelo ?? null, // el que respondió el último turno
      };
    },
  };
}
