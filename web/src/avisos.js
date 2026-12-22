// Avisos de error para la persona: el texto y, si sirve, un enlace para resolverlo.

export const RECARGAR_OPENROUTER = 'https://openrouter.ai/settings/credits';

/** OpenRouter renueva los mensajes gratis a medianoche UTC. */
export function proximaMedianocheUTC(ahora = new Date()) {
  return Date.UTC(ahora.getUTCFullYear(), ahora.getUTCMonth(), ahora.getUTCDate() + 1);
}

/** "hoy a las 7:00 p. m." en el reloj de la persona. Termina en punto ("p. m."). */
export function cuandoSeRenueva(reinicio, ahora = new Date()) {
  const cuando = new Date(reinicio);
  const hora = cuando.toLocaleTimeString('es', { hour: 'numeric', minute: '2-digit', hour12: true });
  const dia = cuando.toDateString() === ahora.toDateString() ? 'hoy' : 'mañana';
  return `${dia} a las ${hora}`;
}

/** Dólares para leer: 0 → "0 dólares"; 0,004 → "menos de 1 centavo"; 1,5 → "1,50 dólares". */
export function dolares(valor) {
  if (!valor || valor <= 0) return '0 dólares';
  if (valor < 0.01) return 'menos de 1 centavo';
  return `${valor.toLocaleString('es', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} dólares`;
}

/**
 * Lo que se le muestra a la persona: { texto, enlace? }.
 * Sin mensajes gratis: dice a qué hora (de su reloj) se renuevan y cómo recargar.
 */
export function explicarError(error, ahora = new Date()) {
  const { codigo, limite, reinicio } = error.detalle ?? {};
  if (codigo !== 'sin-gratis-hoy') return { texto: error.message };
  // La hora ya termina en punto ("p. m."), que cierra la frase.
  return {
    texto:
      `Ya usaste tus ${limite ?? 50} mensajes gratis de hoy en OpenRouter. Vuelves a tener mensajes gratis ` +
      `${cuandoSeRenueva(reinicio, ahora)} Si quieres seguir ahora, recarga crédito en tu cuenta de OpenRouter, ` +
      'con lo que quieras.',
    enlace: { texto: 'Recargar crédito en OpenRouter', url: RECARGAR_OPENROUTER },
  };
}

const POCOS = 5; // desde aquí la pastilla de la IA avisa que quedan pocos

/** Lo que dice la pastilla sobre los mensajes gratis, y si hay que llamar la atención. */
export function textoGratis(quedan) {
  if (quedan <= 0) return { texto: 'Sin mensajes gratis hoy', nivel: 'agotado' };
  if (quedan === 1) return { texto: 'Queda 1 gratis hoy', nivel: 'poco' };
  if (quedan <= POCOS) return { texto: `Quedan ${quedan} gratis hoy`, nivel: 'poco' };
  return { texto: `${quedan} gratis hoy`, nivel: '' };
}

/** Agrega al final de un aviso un enlace que abre en otra pestaña (por ejemplo, para recargar crédito). */
export function agregarEnlace(aviso, { texto, url }) {
  const a = document.createElement('a');
  a.className = 'aviso-enlace';
  a.textContent = texto;
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener';
  aviso.append(' ', a);
}
