// Voz del mesero con Piper, en un hilo aparte para que la página no se congele.
// Recibe: { tipo: 'cargar' } | { tipo: 'decir', id, frases } | { tipo: 'callar' }
// Envía:  progreso | lista | audio | fallo
//
// Piper trabaja en dos pasos:
//   1. texto → fonemas (los sonidos), con espeak-ng compilado para el navegador;
//   2. fonemas → audio, con el modelo de la voz en ONNX Runtime.
import * as ort from 'onnxruntime-web/wasm'; // solo procesador: más liviano
import crearFonemizador from '@diffusionstudio/piper-wasm/build/piper_phonemize.js';
import urlWasmFonemas from '@diffusionstudio/piper-wasm/build/piper_phonemize.wasm?url';
import urlDatosFonemas from '@diffusionstudio/piper-wasm/build/piper_phonemize.data?url';
import { ARCHIVOS_ONNX } from './oido.js';

// Voz "siwis" (mujer, francés de Francia), calidad media: ~63 MB.
// Versión fija del repositorio, para que la voz no cambie sola.
const VOZ =
  'https://huggingface.co/rhasspy/piper-voices/resolve/fec14c5593f04daee96577858146fbe02efa85b3/fr/fr_FR/siwis/medium/fr_FR-siwis-medium.onnx';
const CACHE = 'voz-piper-v1';
// Más de 1 alarga los sonidos: 1,1 ≈ 10 % más lento, para nivel A1.
const LENTITUD = 1.1;

let fonemizador;
let resultado; // lo que el fonemizador imprime en cada llamada
let sesion;
let ajustes; // la configuración que acompaña a la voz (.onnx.json)
let vigente; // id de lo último pedido; lo anterior se descarta
let cola = Promise.resolve(); // se genera una frase a la vez

/** Descarga un archivo, o lo toma de la caché del navegador si ya se bajó antes. */
async function descargar(url, alAvanzar) {
  const cache = await caches.open(CACHE);
  const guardado = await cache.match(url);
  if (guardado) return guardado.arrayBuffer();

  const respuesta = await fetch(url);
  if (!respuesta.ok) throw new Error(`No se pudo descargar la voz (${respuesta.status})`);
  const total = Number(respuesta.headers.get('content-length')) || 0;
  const lector = respuesta.body.getReader();
  const trozos = [];
  let recibido = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    trozos.push(value);
    recibido += value.length;
    if (total) alAvanzar?.(recibido / total);
  }
  const datos = await new Blob(trozos).arrayBuffer();
  await cache.put(url, new Response(datos));
  return datos;
}

/** Paso 1: texto → números de fonemas que entiende el modelo. */
function fonemas(texto) {
  resultado = undefined;
  fonemizador.callMain([
    '-l', ajustes.espeak.voice, // 'fr'
    '--input', JSON.stringify([{ text: texto }]),
    '--espeak_data', '/espeak-ng-data',
  ]);
  if (!resultado) throw new Error(`No se pudo pasar a fonemas: ${texto}`);
  return resultado;
}

/** Paso 2: fonemas → audio (Float32Array). */
async function generar(texto) {
  const ids = fonemas(texto);
  const { noise_scale, length_scale, noise_w } = ajustes.inference;
  const { output } = await sesion.run({
    input: new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]),
    input_lengths: new ort.Tensor('int64', [BigInt(ids.length)], [1]),
    scales: new ort.Tensor('float32', [noise_scale, length_scale * LENTITUD, noise_w], [3]),
  });
  return output.data;
}

async function cargar() {
  ort.env.wasm.wasmPaths = ARCHIVOS_ONNX;
  const [modelo, json] = await Promise.all([
    descargar(VOZ, (parte) => postMessage({ tipo: 'progreso', parte })),
    descargar(`${VOZ}.json`),
  ]);
  ajustes = JSON.parse(new TextDecoder().decode(json));
  fonemizador = await crearFonemizador({
    print: (linea) => (resultado = JSON.parse(linea).phoneme_ids),
    printErr: (mensaje) => console.warn('Fonemas:', mensaje),
    locateFile: (archivo) => (archivo.endsWith('.wasm') ? urlWasmFonemas : urlDatosFonemas),
  });
  // Corre en el procesador: es rápido (~0,5 s por frase en un Mac M1) y no depende de la GPU.
  sesion = await ort.InferenceSession.create(modelo, { executionProviders: ['wasm'] });
  await generar('Bonjour.'); // la primera frase es lenta: se gasta aquí
}

async function decir({ id, frases }) {
  for (const frase of frases) {
    if (id !== vigente) return;
    const audio = await generar(frase);
    if (id !== vigente) return;
    postMessage({ tipo: 'audio', id, audio, frecuencia: ajustes.audio.sample_rate }, [audio.buffer]);
  }
}

onmessage = ({ data }) => {
  if (data.tipo === 'cargar') {
    cola = cargar().then(
      () => postMessage({ tipo: 'lista' }),
      (error) => postMessage({ tipo: 'fallo', mensaje: String(error) }),
    );
  } else {
    vigente = data.tipo === 'decir' ? data.id : undefined;
    if (data.tipo === 'decir') {
      cola = cola.then(() => decir(data)).catch((error) => console.error('Falló la voz:', error));
    }
  }
};
