// Ajustes de DeepSeek, iguales en los dos servidores para que sean comparables.
// Verificado en api-docs.deepseek.com el 2026-12-17.

export const BASE_URL = 'https://api.deepseek.com';
export const TIEMPO_MAXIMO_MS = 20_000;
export const REINTENTOS_RED = 1;

const COMUN = {
  model: 'deepseek-flash',
  // El razonamiento viene activado por defecto; en voz agrega demasiada espera.
  thinking: { type: 'disabled' },
};

export const PARAMETROS_TURNO = {
  ...COMUN,
  temperature: 0.7,
  max_tokens: 500,
  // Exige que el prompt mencione "json". A veces devuelve contenido vacío.
  response_format: { type: 'json_object' },
};

// Temperatura baja: debe citar al alumno con exactitud, no ser creativo.
export const PARAMETROS_RESUMEN = { ...COMUN, temperature: 0.2, max_tokens: 1200 };
