// Cliente de la IA que hace de profesor: OpenRouter, DeepSeek u Ollama (ver shared/src/modelo.js).
import OpenAI from 'openai';
import {
  ModeloNoDisponible,
  REINTENTOS_RED,
  TIEMPO_FICHA_MS,
  TIEMPO_MAXIMO_MS,
  esquemaFichaCreada,
  leerJSON,
  leerRespuesta,
  parametros,
} from '@talkia/shared';

/**
 * config: lo que devuelve configurarIA().
 * Cada llamada puede traer la key de la persona (cuenta de OpenRouter conectada en la página):
 * se usa para esa llamada y no se guarda.
 */
export function crearIA(config) {
  const { turno, resumen, ficha } = parametros(config);
  const crearCliente = (apiKey) =>
    new OpenAI({
      apiKey,
      baseURL: config.baseURL,
      defaultHeaders: config.cabeceras,
      timeout: TIEMPO_MAXIMO_MS,
      maxRetries: REINTENTOS_RED,
    });
  const propio = config.apiKey && crearCliente(config.apiKey);

  async function completar(params, messages, apiKey, opciones) {
    // La key del .env manda: si existe, la de la página no se usa.
    const cliente = propio || crearCliente(apiKey);
    try {
      const r = await cliente.chat.completions.create({ ...params, messages }, opciones);
      // r.model: el que respondió de verdad (con OpenRouter puede ser uno de respaldo).
      return { texto: r.choices?.[0]?.message?.content ?? '', modelo: r.model ?? null };
    } catch (error) {
      throw new ModeloNoDisponible(error);
    }
  }

  return {
    /** { datos, modelo }: datos es la respuesta validada, o null si el JSON vino mal dos veces. */
    async responder(mensajes, apiKey) {
      let modelo = null;
      for (let intento = 1; intento <= 2; intento++) {
        const r = await completar(turno, mensajes, apiKey);
        modelo = r.modelo;
        const leida = leerRespuesta(r.texto);
        if (leida.ok) return { datos: leida.datos, modelo };
        console.warn(`Respuesta no válida de ${modelo ?? 'la IA'} (intento ${intento}): ${leida.motivo}`);
      }
      return { datos: null, modelo };
    },

    async resumir(mensajes, apiKey) {
      return (await completar(resumen, mensajes, apiKey)).texto.trim();
    },

    /**
     * { datos, modelo }: la situación nueva (sin id, idioma ni nivel), o datos null si vino mal dos veces.
     * Si la primera falla, se le muestra a la IA qué estuvo mal para que lo corrija.
     */
    async crearFicha(mensajes, apiKey) {
      let conversacion = mensajes;
      for (let intento = 1; intento <= 2; intento++) {
        const r = await completar(ficha, conversacion, apiKey, { timeout: TIEMPO_FICHA_MS });
        const leida = leerJSON(r.texto, esquemaFichaCreada);
        if (leida.ok) return { datos: leida.datos, modelo: r.modelo };
        console.warn(`Ficha no válida de ${r.modelo ?? 'la IA'} (intento ${intento}): ${leida.motivo}`);
        conversacion = [
          ...mensajes,
          { role: 'assistant', content: r.texto.slice(0, 4000) },
          { role: 'user', content: `La ficha tiene errores:\n${leida.motivo}\nCorrígela y responde solo con el objeto json completo.` },
        ];
      }
      return { datos: null, modelo: null };
    },
  };
}
