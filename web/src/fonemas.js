// Ayudas para el paso texto → fonemas de Piper. Sin dependencias, para poder probarlas en Node.

/**
 * El fonemizador (espeak-ng compilado a WebAssembly) se rompe siempre en la llamada 86
 * ("Aborted()"), en cualquier idioma: una clase larga dejaría sin voz al personaje.
 * Crear uno nuevo cada 50 frases lo evita (medido: 3000 frases sin fallar, ~7 ms cada vez).
 */
export const FRASES_POR_FONEMIZADOR = 50;

/**
 * Las voces de Piper 1.5 o más nuevas (como "joe") tienen un código propio para algunos
 * sonidos dobles, como la "ai" de "like". El fonemizador es más viejo y los manda
 * separados: aquí se juntan según la tabla de la voz. Las voces viejas no traen
 * vowel_clusters y quedan igual.
 *
 * ids: los códigos del fonemizador, con 0 (pausa corta) entre cada sonido.
 */
export function unirVocales(ids, { vowel_clusters: grupos = [], phoneme_id_map: tabla = {} }) {
  const pares = new Map();
  for (const [a, b] of grupos) {
    const [junto] = tabla[a + b] ?? [];
    const [ia] = tabla[a] ?? [];
    const [ib] = tabla[b] ?? [];
    if (junto !== undefined && ia !== undefined && ib !== undefined) pares.set(`${ia},${ib}`, junto);
  }
  if (!pares.size) return ids;

  const salida = [];
  for (let i = 0; i < ids.length; i++) {
    const junto = ids[i + 1] === 0 ? pares.get(`${ids[i]},${ids[i + 2]}`) : undefined;
    if (junto === undefined) {
      salida.push(ids[i]);
    } else {
      salida.push(junto);
      i += 2; // se saltan la pausa y el segundo sonido
    }
  }
  return salida;
}
