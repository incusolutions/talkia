import { z } from 'zod';
import { CODIGOS_IDIOMA } from './idiomas.js';

const texto = z.string().trim().min(1);

// Ids en minúsculas con guiones. También impide rutas como "../.env".
export const esquemaId = z
  .string()
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Usa solo minúsculas, números y guiones');

export const esquemaObjetivo = z.strictObject({
  id: esquemaId,
  meta: texto,
  frases: z.array(texto).min(1),
});

// Estricto: un campo mal escrito en la ficha da error en vez de ignorarse.
export const esquemaFicha = z.strictObject({
  id: esquemaId,
  titulo: texto,
  // Idioma que se practica: decide la voz, el reconocimiento y en qué habla el personaje.
  idioma: z.enum(CODIGOS_IDIOMA),
  nivel: z.enum(['A1', 'A2', 'B1', 'B2', 'C1', 'C2']),
  rol_profesor: texto,
  // Opcional: el nombre con que aparece en la llamada y con que se presenta si se lo preguntan.
  nombre_profesor: texto.optional(),
  rol_alumno: texto,
  saludo_inicial: texto,
  objetivos: z
    .array(esquemaObjetivo)
    .min(1)
    .refine((lista) => new Set(lista.map((o) => o.id)).size === lista.length, {
      message: 'Hay objetivos con el mismo id',
    }),
  vocabulario: z.array(texto),
});

// Lo que devuelve DeepSeek en cada turno. Sin transformaciones, para que
// LangChain pueda convertirlo a JSON Schema en withStructuredOutput.
export const esquemaRespuesta = z.object({
  respuesta: z.string().min(1).describe('Lo que dice el personaje. Único texto que oye el alumno.'),
  objetivo_cumplido: z.boolean().describe('true si el alumno cumplió el objetivo actual en este turno.'),
  error: z
    .string()
    .nullable()
    .describe('El error más importante del alumno, explicado en español, o null si no hubo.'),
  nivel_ayuda: z
    .number()
    .int()
    .min(0)
    .max(3)
    .describe('0 normal, 1 repitió más simple, 2 dio una pista, 3 explicó en español.'),
});

/**
 * Convierte el texto crudo del modelo en una respuesta validada.
 * No lanza: devuelve { ok: true, datos } o { ok: false, motivo }.
 */
export function leerRespuesta(crudo) {
  let json;
  try {
    // Algunos modelos envuelven el JSON en un bloque ```json … ```
    json = JSON.parse(
      String(crudo ?? '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, ''),
    );
  } catch {
    return { ok: false, motivo: 'El modelo no devolvió un JSON válido' };
  }
  const resultado = esquemaRespuesta.safeParse(json);
  return resultado.success
    ? { ok: true, datos: resultado.data }
    : { ok: false, motivo: z.prettifyError(resultado.error) };
}
