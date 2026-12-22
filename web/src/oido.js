// Micrófono del alumno: Silero VAD detecta cuándo empieza y termina de hablar,
// y el worker convierte ese audio en texto. El audio no sale del navegador.
import { MicVAD } from '@ricky0123/vad-web';
import { modelDownload } from './earshot/modelstore.ts';
import { MODELO_OIDO } from './modelos.js';

// Silencio que cierra el turno. Alto a propósito: un principiante hace pausas
// a mitad de frase ("I'd like... um... a coffee").
const SILENCIO_MS = 1200;
// Más corto que el valor normal (400), para no perder un "Yes" o un "Tea".
const HABLA_MINIMA_MS = 250;

// Archivos del detector, con versiones fijas: deben coincidir con package-lock.json
// (lo comprueba web/test/oido.test.js).
export const ARCHIVOS_VAD = 'https://cdn.jsdelivr.net/npm/@ricky0123/vad-web@0.0.31/dist/';
export const ARCHIVOS_ONNX = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/';

/** Descarta ruidos que se transcriben como nada o solo como signos. */
export const tienePalabras = (texto) => /\p{L}|\p{N}/u.test(texto);

/**
 * alCambiar({ estado, parte, mensaje }): 'apagado' | 'cargando' | 'escuchando' | 'hablando' | 'entendiendo' | 'fallo'
 * alHablar(): el alumno empezó a hablar (sirve para interrumpir al profesor).
 * alOir(texto, ms): frase terminada y cuánto tardó en transcribirse.
 */
export function crearOido({ alCambiar, alHablar, alOir }) {
  let worker;
  let carga; // promesa: el modelo se carga una sola vez
  let cargado = false;
  let vad; // { flujo, detector } mientras escucha
  let intento = 0; // cambia al encender o apagar; descarta lo que llegue de antes
  let porTranscribir = 0;
  let idioma = 'fr'; // el que se practica: Earshot acierta más si lo sabe

  function cargarModelo() {
    carga ??= new Promise((resolver, rechazar) => {
      worker = new Worker(new URL('./oido.worker.js', import.meta.url), { type: 'module' });
      worker.onerror = (evento) => rechazar(new Error(evento.message));
      worker.onmessage = ({ data }) => {
        if (data.tipo === 'progreso') avisarCarga(data);
        else if (data.tipo === 'lista') (cargado = true), resolver();
        else if (data.tipo === 'fallo') rechazar(new Error('No cargó el modelo'));
        else recibirTexto(data);
      };
      worker.postMessage({ tipo: 'cargar' });
    }).catch((error) => {
      worker.terminate();
      carga = undefined; // permite volver a intentarlo
      throw error;
    });
    return carga;
  }

  let cargando = false;
  let alAvanzar; // el de precargar(), mientras se prepara la llamada
  function avisarCarga({ parte, hecho, total }) {
    alAvanzar?.(hecho, total);
    if (cargando) alCambiar({ estado: 'cargando', parte, hecho, total });
  }

  /** Carga el modelo sin encender el micrófono. alAvanzarCarga(hecho, total) en bytes. */
  async function precargar(alAvanzarCarga) {
    alAvanzar = alAvanzarCarga;
    try {
      await cargarModelo();
    } finally {
      alAvanzar = undefined;
    }
  }

  /** Corta una carga a medias (por ejemplo, si cancela la preparación). Lo ya bajado queda guardado. */
  function cancelarCarga() {
    if (vad || cargado) return;
    worker?.terminate();
    carga = undefined;
  }

  function recibirTexto({ texto, ms }) {
    porTranscribir--;
    if (!vad) return; // se apagó mientras tanto
    alCambiar({ estado: 'escuchando' });
    if (tienePalabras(texto)) alOir(texto, ms);
  }

  async function crearVad(flujo) {
    return MicVAD.new({
      model: 'v5',
      startOnLoad: false,
      redemptionMs: SILENCIO_MS,
      minSpeechMs: HABLA_MINIMA_MS,
      baseAssetPath: ARCHIVOS_VAD,
      onnxWASMBasePath: ARCHIVOS_ONNX,
      getStream: async () => flujo,
      onSpeechStart: () => alCambiar({ estado: 'hablando' }),
      // "Real": ya habló lo suficiente. Así una tos no calla al profesor.
      onSpeechRealStart: alHablar,
      onVADMisfire: () => alCambiar({ estado: porTranscribir ? 'entendiendo' : 'escuchando' }),
      onSpeechEnd: (audio) => {
        porTranscribir++;
        alCambiar({ estado: 'entendiendo' });
        worker.postMessage({ tipo: 'transcribir', audio, idioma }, [audio.buffer]);
      },
    });
  }

  /** Suelta el micrófono. Se detiene el flujo aparte: destroy() falla si no llegó a arrancar. */
  function soltar({ flujo, detector }) {
    detector?.destroy().catch(() => {});
    for (const pista of flujo?.getTracks() ?? []) pista.stop();
  }

  /** Pide permiso, carga lo necesario y empieza a escuchar. Llamar desde un clic. */
  async function encender({ microfono, idioma: practica = 'fr' } = {}) {
    idioma = practica;
    const mio = ++intento;
    const nuevo = {};
    cargando = true;
    alCambiar({ estado: 'cargando' });
    try {
      nuevo.flujo = await navigator.mediaDevices.getUserMedia({
        // El cancelador de eco evita que el micrófono oiga al propio profesor.
        audio: {
          ...(microfono && { deviceId: { exact: microfono } }),
          channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true,
        },
      });
      [nuevo.detector] = await Promise.all([crearVad(nuevo.flujo), cargarModelo()]);
      if (mio === intento) await nuevo.detector.start();
    } catch (error) {
      soltar(nuevo);
      if (mio === intento) fallar(error);
      return;
    }
    if (mio !== intento) return soltar(nuevo); // se apagó mientras cargaba
    cargando = false;
    vad = nuevo;
    nuevo.flujo.getTracks()[0].onended = () => {
      apagar();
      alCambiar({ estado: 'fallo', mensaje: 'Se desconectó el micrófono.' });
    };
    alCambiar({ estado: 'escuchando' });
  }

  function fallar(error) {
    cargando = false;
    console.error('No se pudo encender el micrófono:', error);
    alCambiar({ estado: 'fallo', mensaje: mensajeDeError(error) });
  }

  function apagar() {
    intento++;
    cargando = false;
    if (vad) soltar(vad);
    vad = undefined;
    alCambiar({ estado: 'apagado' });
  }

  return { encender, apagar, precargar, cancelarCarga };
}

/** Bytes del oído que faltan por descargar en este navegador (0 si ya está guardado). */
export const oidoPorDescargar = () => modelDownload(MODELO_OIDO);

/** Pide permiso para el micrófono y lo suelta enseguida. Así el aviso del navegador sale antes de la llamada. */
export async function pedirPermiso(microfono) {
  const flujo = await navigator.mediaDevices.getUserMedia({
    audio: microfono ? { deviceId: { exact: microfono } } : true,
  });
  for (const pista of flujo.getTracks()) pista.stop();
}

export function mensajeDeError(error) {
  const mensajes = {
    NotAllowedError:
      'El navegador no tiene permiso para usar el micrófono. Actívalo junto a la dirección de la página.',
    NotFoundError: 'No se encontró ningún micrófono.',
    OverconstrainedError: 'No se encontró el micrófono elegido. Elige otro en la lista.',
  };
  return mensajes[error.name] ?? 'No se pudo preparar el micrófono. Puedes seguir por escrito.';
}
