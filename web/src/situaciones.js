// Las situaciones que crea cada persona. Viven en su navegador (localStorage): no hace falta
// base de datos ni cuentas, y nadie ve las de otros. Las de ejemplo están en /clases.
import { esquemaFicha } from '@talkia/shared/esquemas';
import { z } from 'zod';

z.config(z.locales.es()); // errores de validación en español

const CLAVE = 'situaciones';

/** Las guardadas que siguen siendo válidas (una ficha rota se ignora en vez de romper la página). */
export function leerSituaciones() {
  let guardadas;
  try {
    guardadas = JSON.parse(localStorage.getItem(CLAVE) ?? '[]');
  } catch {
    return [];
  }
  return Array.isArray(guardadas) ? guardadas.filter((f) => esquemaFicha.safeParse(f).success) : [];
}

/** Guarda o reemplaza (mismo id). Devuelve la lista nueva. */
export function guardarSituacion(ficha) {
  const lista = [...leerSituaciones().filter((f) => f.id !== ficha.id), ficha];
  localStorage.setItem(CLAVE, JSON.stringify(lista));
  return lista;
}

export function borrarSituacion(id) {
  const lista = leerSituaciones().filter((f) => f.id !== id);
  localStorage.setItem(CLAVE, JSON.stringify(lista));
  return lista;
}

// Cómo se llama cada campo en el editor, para que el error diga dónde corregir.
const CAMPOS = {
  titulo: 'Título',
  idioma: 'Idioma',
  nivel: 'Nivel',
  nombre_profesor: 'Nombre del personaje',
  rol_profesor: 'Quién es el personaje',
  rol_alumno: 'Tu papel',
  saludo_inicial: 'Lo primero que dice',
  objetivos: 'Objetivos',
  vocabulario: 'Vocabulario',
};

function dondeEsta([campo, i, sub]) {
  if (campo === 'objetivos' && i !== undefined) return `Objetivo ${i + 1}${sub === 'frases' ? ', frases' : ''}`;
  if (campo === 'vocabulario' && i !== undefined) return `Vocabulario, línea ${i + 1}`;
  return CAMPOS[campo] ?? String(campo ?? 'Ficha');
}

/** Valida con el mismo esquema que el servidor. { ok, ficha } o { ok: false, motivo }. */
export function revisarFicha(datos) {
  const resultado = esquemaFicha.safeParse(datos, { reportInput: true }); // para saber si falta
  if (resultado.success) return { ok: true, ficha: resultado.data };
  const motivos = resultado.error.issues.map((problema) => {
    const falta = problema.code === 'invalid_type' && problema.input === undefined;
    const vacio = problema.code === 'too_small' && problema.origin === 'string';
    const pocos = problema.code === 'too_small' && problema.origin === 'array';
    const mensaje = falta || vacio ? 'falta' : pocos ? `agrega al menos ${problema.minimum}` : problema.message;
    return `${dondeEsta(problema.path)}: ${mensaje}`;
  });
  return { ok: false, motivo: [...new Set(motivos)].join('\n') };
}

/** Un id libre para una situación propia (las de /clases no empiezan así). */
export const idNuevo = () => `propia-${crypto.randomUUID().slice(0, 8)}`;
