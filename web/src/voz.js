// Voz del profesor: pide el audio al worker y lo reproduce frase por frase.
import { IDIOMAS } from '@talkia/shared/idiomas';
import { CACHE_VOZ } from './modelos.js';

/** Si la voz de ese idioma ya está guardada en este navegador. */
export async function vozGuardada(idioma) {
  try {
    return Boolean(await (await caches.open(CACHE_VOZ)).match(IDIOMAS[idioma].voz));
  } catch {
    return false; // sin Cache API
  }
}

/**
 * La voz es francesa o inglesa: leería mal la ayuda en español (nivel 3), que queda solo escrita.
 * Solo cuenta palabras y acentos que el francés y el inglés no usan ("la", "que" o "en" existen en francés).
 */
export function pareceEspanol(texto) {
  const comunes =
    texto.match(/(?<![\p{L}'’])(el|los|las|del|para|con|una|puedes|decir|intenta|inténtalo|significa|pero|cómo|quieres|está|también|otra|vez)(?![\p{L}'’])/giu) ?? [];
  return /[¿¡ñáíóú]/i.test(texto) || comunes.length >= 2;
}

/** Divide en frases para que la primera suene antes, uniendo las muy cortas. */
export function partirEnFrases(texto, idioma = 'fr') {
  const frases = [];
  for (const { segment } of new Intl.Segmenter(idioma, { granularity: 'sentence' }).segment(texto)) {
    if (frases.length && frases.at(-1).length < 25) frases[frases.length - 1] += segment;
    else frases.push(segment);
  }
  return frases.map((f) => f.trim()).filter(Boolean);
}

/**
 * alCambiar({ estado, parte }): estado es 'cargando' | 'lista' | 'fallo'; parte va de 0 a 1.
 * alSonar(ms): espera desde que se pidió hasta que empezó a sonar.
 * alHablar(sonando): true cuando empieza a sonar algo; false cuando ya no suena nada.
 */
export function crearVoz({ alCambiar, alSonar, alHablar = () => {} }) {
  let worker;
  let lista = false;
  let contexto;
  let pedido = 0;
  let pedidoEn;
  let pendiente; // lo último que se quiso decir mientras la voz cargaba
  let finAnterior = 0;
  let salida = ''; // altavoz elegido; '' es el predeterminado
  let idioma; // el de la voz cargada o cargándose
  const sonando = new Set();
  let espera; // { promesa, resolver, rechazar } de la carga en curso

  function recibir({ data }) {
    if (data.tipo === 'progreso') {
      alCambiar({ estado: 'cargando', parte: data.parte });
    } else if (data.tipo === 'lista') {
      lista = true;
      espera?.resolver();
      alCambiar({ estado: 'lista' });
      if (pendiente) hablar(pendiente);
    } else if (data.tipo === 'fallo') {
      fallar(data.mensaje);
    } else if (data.id === pedido) {
      reproducir(data);
    }
  }

  function fallar(mensaje) {
    console.error('No se pudo cargar la voz:', mensaje);
    worker?.terminate();
    worker = undefined; // permite volver a intentarlo
    lista = false;
    espera?.rechazar(new Error(mensaje));
    alCambiar({ estado: 'fallo' });
  }

  /** Una promesa que se cumple cuando la voz está lista (o falla). */
  function cuandoEsteLista() {
    if (lista) return Promise.resolve();
    return espera?.promesa ?? Promise.reject(new Error('La voz no se está cargando'));
  }

  /** Crea o reanuda el audio. Llamar dentro de un clic: el navegador no deja sonar audio sin uno. */
  function desbloquear() {
    if (!contexto) {
      contexto = new AudioContext();
      if (salida) cambiarSalida(salida);
    }
    contexto.resume();
  }

  function reproducir({ audio, frecuencia }) {
    const buffer = contexto.createBuffer(1, audio.length, frecuencia);
    buffer.copyToChannel(audio, 0);
    const fuente = new AudioBufferSourceNode(contexto, { buffer });
    fuente.connect(contexto.destination);
    fuente.onended = () => {
      sonando.delete(fuente);
      if (!sonando.size) alHablar(false);
    };
    if (!sonando.size) alHablar(true);
    sonando.add(fuente);

    const inicio = Math.max(contexto.currentTime, finAnterior);
    fuente.start(inicio);
    finAnterior = inicio + buffer.duration;
    if (pedidoEn) alSonar(Math.round(performance.now() - pedidoEn));
    pedidoEn = undefined;
  }

  /**
   * Llamar desde un clic: el navegador no deja sonar audio sin acción del usuario.
   * idioma: 'fr' | 'en'. Si cambia, se carga la otra voz (la anterior queda guardada en el navegador).
   */
  function preparar(nuevoIdioma) {
    desbloquear();
    if (worker && nuevoIdioma === idioma) return;
    callar();
    worker?.terminate();
    lista = false;
    idioma = nuevoIdioma;
    espera = {};
    espera.promesa = new Promise((resolver, rechazar) => Object.assign(espera, { resolver, rechazar }));
    espera.promesa.catch(() => {}); // quien la necesite la espera con cuandoEsteLista()
    worker = new Worker(new URL('./voz.worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = recibir;
    worker.onerror = (evento) => fallar(evento.message);
    worker.postMessage({ tipo: 'cargar', idioma });
    alCambiar({ estado: 'cargando' });
  }

  /** Corta lo que suena y descarta lo que falte. La entrada por voz la usará para interrumpir. */
  function callar() {
    pedido++;
    pendiente = undefined;
    finAnterior = 0;
    for (const fuente of sonando) fuente.stop();
    if (sonando.size) alHablar(false);
    sonando.clear();
    worker?.postMessage({ tipo: 'callar' });
  }

  function hablar(texto) {
    callar();
    if (pareceEspanol(texto)) return;
    if (!lista) {
      pendiente = texto;
      return;
    }
    pedidoEn = performance.now();
    worker.postMessage({ tipo: 'decir', id: pedido, frases: partirEnFrases(texto, idioma) });
  }

  /** Elige el altavoz o los audífonos. Solo en navegadores que lo permiten (Chrome, Edge). */
  function cambiarSalida(id) {
    salida = id;
    contexto?.setSinkId?.(id).catch((error) => console.warn('No se pudo cambiar el altavoz:', error));
  }

  /** Corta una carga a medias (si cancela la preparación). Lo ya bajado queda guardado. */
  function cancelarCarga() {
    if (lista || !worker) return;
    worker.terminate();
    worker = undefined;
    espera?.rechazar(new Error('Cancelada'));
  }

  return { preparar, desbloquear, cuandoEsteLista, cancelarCarga, hablar, callar, cambiarSalida };
}
