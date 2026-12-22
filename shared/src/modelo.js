// Qué IA hace de profesor y con qué ajustes. Los dos servidores usan esto mismo.
// Las tres hablan el formato de OpenAI: cambia la dirección, el modelo y algún ajuste.
//
// Elección (variable IA del .env, o automática):
//   - Hay OPENROUTER_API_KEY → OpenRouter con esa key.
//   - Si no, hay DEEPSEEK_API_KEY → DeepSeek.
//   - Si no hay ninguna → OpenRouter, y cada persona conecta su cuenta desde la página.

export const TIEMPO_MAXIMO_MS = 20_000;
// Crear una situación escribe bastante más que un turno: se le da más tiempo.
export const TIEMPO_FICHA_MS = 90_000; // medido: de 6 a 51 s con nemotron gratis
export const REINTENTOS_RED = 1;

export const PROVEEDORES = {
  openrouter: {
    nombre: 'OpenRouter',
    baseURL: 'https://openrouter.ai/api/v1',
    // Gratis, sin razonamiento obligatorio y con JSON. Medido el 2026-12-21 con los prompts reales:
    // - nemotron-3.5-super-vl: 1,3–2,6 s, objetivos, errores y ayuda bien en francés e inglés.
    // - gemma-4 (31b y 26b): saturados ese día ("rate-limited upstream"); quedan de respaldo.
    // - Descartados: nemotron-3.5-lightning (marca mal objetivos), nemotron-3-ultra (404),
    //   glm-5.3 (siempre razona: demasiado lento para voz).
    // Si uno falla o está saturado, OpenRouter prueba el siguiente. Solo modelos ":free":
    // un modelo de pago en esta lista cobraría cuando le toque.
    modelos: ['nvidia/nemotron-3.5-super-vl:free', 'google/gemma-4-31b-it:free', 'google/gemma-4-26b-a4b-it:free'],
    // Sin razonamiento: en voz agrega demasiada espera.
    extra: (modelos) => ({ models: modelos, reasoning: { enabled: false } }),
    // Para que OpenRouter sepa qué app hace las peticiones.
    cabeceras: { 'HTTP-Referer': 'https://github.com/talkia', 'X-OpenRouter-Title': 'talkia' },
  },
  deepseek: {
    nombre: 'DeepSeek',
    baseURL: 'https://api.deepseek.com', // verificado en api-docs.deepseek.com el 2026-12-17
    modelos: ['deepseek-flash'],
    extra: () => ({ thinking: { type: 'disabled' } }),
  },
  ollama: {
    nombre: 'Ollama',
    baseURL: 'http://localhost:11434/v1', // corre en la misma computadora, sin key
    modelos: ['qwen3:8b'],
    extra: () => ({}),
  },
};

/**
 * Lee la configuración del .env. Con OpenRouter sin key no falla: cada persona
 * conecta su cuenta desde la página (conectar = true).
 */
export function configurarIA(env = process.env) {
  const keys = { openrouter: env.OPENROUTER_API_KEY, deepseek: env.DEEPSEEK_API_KEY, ollama: 'ollama' };
  const proveedor =
    env.IA?.trim().toLowerCase() || (keys.openrouter ? 'openrouter' : keys.deepseek ? 'deepseek' : 'openrouter');
  const datos = PROVEEDORES[proveedor];
  if (!datos) throw new Error(`IA="${env.IA}" no existe. Usa: ${Object.keys(PROVEEDORES).join(', ')}`);

  const apiKey = keys[proveedor]?.trim() || undefined;
  if (!apiKey && proveedor === 'deepseek') throw new Error('IA=deepseek necesita DEEPSEEK_API_KEY en el .env');

  // MODELO admite varios separados por comas (OpenRouter usa los siguientes de respaldo).
  const modelos = env.MODELO?.split(',').map((m) => m.trim()).filter(Boolean);
  return {
    proveedor,
    nombre: datos.nombre,
    baseURL: env.IA_URL?.trim() || datos.baseURL,
    apiKey,
    conectar: !apiKey, // solo pasa con OpenRouter
    modelos: modelos?.length ? modelos : datos.modelos,
    cabeceras: datos.cabeceras ?? {},
    extra: datos.extra,
  };
}

/**
 * Los modelos de una llamada, en orden: el que eligió la persona primero y los demás de
 * respaldo. Sin elección (o una que no está en la lista del servidor), la lista tal cual.
 * La persona solo puede elegir entre los modelos del servidor: así nunca elige uno de pago
 * que pagaría la key del .env.
 */
export function ordenarModelos(modelos, elegido) {
  if (!elegido || !modelos.includes(elegido)) return modelos;
  return [elegido, ...modelos.filter((m) => m !== elegido)];
}

/** Parámetros de cada llamada. Iguales en los dos servidores para que sean comparables. */
export function parametros({ modelos, extra }) {
  const comun = { model: modelos[0], ...extra(modelos) };
  return {
    turno: {
      ...comun,
      temperature: 0.7,
      max_tokens: 500,
      // Exige que el prompt mencione "json". DeepSeek a veces devuelve contenido vacío.
      response_format: { type: 'json_object' },
    },
    // Temperatura baja: debe citar al alumno con exactitud, no ser creativo.
    resumen: { ...comun, temperature: 0.2, max_tokens: 1200 },
    // Crear una situación: algo de creatividad, y espacio para la ficha completa.
    ficha: { ...comun, temperature: 0.8, max_tokens: 2000, response_format: { type: 'json_object' } },
  };
}
