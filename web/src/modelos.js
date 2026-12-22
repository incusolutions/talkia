// Lo que la página descarga para hablar por voz, en un archivo aparte y sin dependencias:
// lo usan la página (para avisar antes de descargar) y los workers (para descargarlo).

// El oído (voz → texto, Earshot). Versión fija del modelo. ~286 MB con WebGPU; sin WebGPU, ~307 MB.
export const MODELO_OIDO =
  'https://huggingface.co/rjwittams/cohere-transcribe-2-nano-onnx-q4/resolve/9cc0018099d977756fb517f2f03c118a7661b661/';
export const MB_OIDO = 286;

// La voz del personaje (texto → voz, Piper). Las dos voces (siwis y joe, "medium") pesan 63 MB.
export const CACHE_VOZ = 'voz-piper-v1';
export const MB_VOZ = 63;

// Programas que hacen funcionar los modelos (ONNX Runtime, espeak-ng, el detector de habla).
export const MB_PROGRAMAS = 40;
