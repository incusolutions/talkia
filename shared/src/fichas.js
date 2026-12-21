import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { ClaseNoEncontrada } from './errores.js';
import { esquemaFicha, esquemaId } from './esquemas.js';

export const CARPETA_CLASES = fileURLToPath(new URL('../../clases/', import.meta.url));

/** Carga y valida la ficha /clases/<claseId>.json */
export async function cargarFicha(claseId, carpeta = CARPETA_CLASES) {
  // claseId llega del navegador: se valida antes de usarlo en una ruta.
  if (!esquemaId.safeParse(claseId).success) throw new ClaseNoEncontrada(claseId);

  let contenido;
  try {
    contenido = await readFile(path.join(carpeta, `${claseId}.json`), 'utf8');
  } catch (e) {
    if (e.code === 'ENOENT') throw new ClaseNoEncontrada(claseId);
    throw e;
  }

  let json;
  try {
    json = JSON.parse(contenido);
  } catch (e) {
    throw new Error(`La ficha ${claseId}.json no es un JSON válido: ${e.message}`);
  }

  const resultado = esquemaFicha.safeParse(json);
  if (!resultado.success) {
    throw new Error(`La ficha ${claseId}.json tiene errores:\n${z.prettifyError(resultado.error)}`);
  }
  if (resultado.data.id !== claseId) {
    throw new Error(`La ficha ${claseId}.json tiene id "${resultado.data.id}"; deben coincidir`);
  }
  return resultado.data;
}

/** Carga todas las fichas, en orden alfabético de archivo. */
export async function listarFichas(carpeta = CARPETA_CLASES) {
  const archivos = (await readdir(carpeta)).filter((a) => a.endsWith('.json')).sort();
  const fichas = [];
  for (const archivo of archivos) {
    const id = path.basename(archivo, '.json');
    if (!esquemaId.safeParse(id).success) {
      throw new Error(`Nombre de ficha no válido: ${archivo} (usa minúsculas, números y guiones)`);
    }
    fichas.push(await cargarFicha(id, carpeta));
  }
  return fichas;
}
