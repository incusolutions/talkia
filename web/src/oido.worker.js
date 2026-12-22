// Voz a texto en un hilo aparte, con el código de Earshot (ver earshot/ORIGEN.md).
// Recibe: { tipo: 'cargar' } | { tipo: 'transcribir', audio, idioma } (Float32Array, 16 kHz; 'fr' | 'en')
// Envía:  progreso | lista | texto | fallo
import { Transcriber } from './earshot/asr.ts';
import { MODELO_OIDO } from './modelos.js';

const OPCIONES = {
  // Literal: no corrige la gramática. Es lo que permite al profesor ver los errores.
  mode: 'verbatim',
  timestamps: false,
};

let transcriptor;

// Con el idioma fijo acierta más en frases cortas, y aun así transcribe bien la ayuda pedida en español.
const transcribir = async (audio, idioma = 'fr') =>
  (await transcriptor.transcribe(audio, { ...OPCIONES, language: idioma }))
    .map((parte) => parte.text)
    .join(' ')
    .trim();

onmessage = async ({ data }) => {
  try {
    if (data.tipo === 'cargar') {
      transcriptor = await Transcriber.load({
        base: `${location.origin}${import.meta.env.BASE_URL}earshot/`,
        dir: MODELO_OIDO, // el navegador lo guarda después de la primera vez
        onProgress: (hecho, total) => total && postMessage({ tipo: 'progreso', parte: hecho / total, hecho, total }),
      });
      await transcribir(new Float32Array(16000).fill(0.01)); // la primera vez es lenta: se gasta aquí
      postMessage({ tipo: 'lista' });
    } else {
      const inicio = performance.now();
      const texto = await transcribir(data.audio, data.idioma);
      postMessage({ tipo: 'texto', texto, ms: Math.round(performance.now() - inicio) });
    }
  } catch (error) {
    console.error('Falló el reconocimiento de voz:', error);
    postMessage(data.tipo === 'cargar' ? { tipo: 'fallo' } : { tipo: 'texto', texto: '' });
  }
};
