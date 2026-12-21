import OpenAI from 'openai';
import {
  BASE_URL,
  ModeloNoDisponible,
  PARAMETROS_RESUMEN,
  PARAMETROS_TURNO,
  REINTENTOS_RED,
  TIEMPO_MAXIMO_MS,
  leerRespuesta,
} from '@talkia/shared';

export function crearDeepSeek({ apiKey, baseURL = BASE_URL }) {
  const cliente = new OpenAI({
    apiKey,
    baseURL,
    timeout: TIEMPO_MAXIMO_MS,
    maxRetries: REINTENTOS_RED,
  });

  async function completar(parametros, messages) {
    try {
      const r = await cliente.chat.completions.create({ ...parametros, messages });
      return r.choices?.[0]?.message?.content ?? '';
    } catch (error) {
      throw new ModeloNoDisponible(error);
    }
  }

  return {
    /** Respuesta validada del profesor, o null si el JSON vino mal dos veces. */
    async responder(mensajes) {
      for (let intento = 1; intento <= 2; intento++) {
        const leida = leerRespuesta(await completar(PARAMETROS_TURNO, mensajes));
        if (leida.ok) return leida.datos;
        console.warn(`Respuesta no válida (intento ${intento}): ${leida.motivo}`);
      }
      return null;
    },

    async resumir(mensajes) {
      return (await completar(PARAMETROS_RESUMEN, mensajes)).trim();
    },
  };
}
