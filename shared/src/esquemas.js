import { z } from 'zod';
import { CODIGOS_IDIOMA } from './idiomas.js';

// Con límites: una ficha también puede llegar del navegador (situaciones creadas por la persona).
const texto = z.string().trim().min(1).max(400);

// Ids en minúsculas con guiones. También impide rutas como "../.env".
export const esquemaId = z
  .string()
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Usa solo minúsculas, números y guiones');

export const esquemaObjetivo = z.strictObject({
  id: esquemaId,
  meta: texto,
  frases: z.array(texto).min(1).max(6),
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
    .max(8)
    .refine((lista) => new Set(lista.map((o) => o.id)).size === lista.length, {
      message: 'Hay objetivos con el mismo id',
    }),
  vocabulario: z.array(texto).max(20),
});

// Lo que escribe la IA al crear una situación: el id, el idioma y el nivel los pone talkia.
export const esquemaFichaCreada = esquemaFicha.omit({ id: true, idioma: true, nivel: true });

/** Lo que pide la persona para crear una situación. */
// El modelo que eligió la persona en la página (opcional). El motor revisa que esté permitido.
export const esquemaModeloElegido = z.string().trim().min(1).max(120).optional();

export const esquemaPedidoFicha = z.object({
  descripcion: z.string().trim().min(10, 'Cuenta un poco más: al menos 10 letras').max(600),
  idioma: esquemaFicha.shape.idioma,
  nivel: esquemaFicha.shape.nivel,
  modelo: esquemaModeloElegido,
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
 * Convierte el texto crudo del modelo en un objeto validado con el esquema.
 * No lanza: devuelve { ok: true, datos } o { ok: false, motivo }.
 */
export function leerJSON(crudo, esquema) {
  let json;
  try {
    // Algunos modelos envuelven el JSON en un bloque ```json … ```
    json = JSON.parse(
      String(crudo ?? '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, ''),
    );
  } catch {
    return { ok: false, motivo: 'El modelo no devolvió un JSON válido' };
  }
  const resultado = esquema.safeParse(json);
  return resultado.success
    ? { ok: true, datos: resultado.data }
    : { ok: false, motivo: z.prettifyError(resultado.error) };
}

/** La respuesta del profesor en cada turno. */
export const leerRespuesta = (crudo) => leerJSON(crudo, esquemaRespuesta);
