// Avisos de error para la persona: el texto y, si sirve, un enlace para resolverlo.

export const RECARGAR_OPENROUTER = 'https://openrouter.ai/settings/credits';

/**
 * Lo que se le muestra a la persona: { texto, enlace? }.
 * Sin mensajes gratis: dice a qué hora (de su reloj) se renuevan y cómo recargar.
 */
export function explicarError(error, ahora = new Date()) {
  const { codigo, limite, reinicio } = error.detalle ?? {};
  if (codigo !== 'sin-gratis-hoy') return { texto: error.message };
  const cuando = new Date(reinicio);
  const hora = cuando.toLocaleTimeString('es', { hour: 'numeric', minute: '2-digit', hour12: true }) // "7:00 p. m.";
  // "a. m." o "p. m.": la hora ya termina en punto, que cierra la frase
  const dia = cuando.toDateString() === ahora.toDateString() ? 'hoy' : 'mañana';
  return {
    texto:
      `Ya usaste tus ${limite ?? 50} mensajes gratis de hoy en OpenRouter. Vuelves a tener mensajes gratis ` +
      `${dia} a las ${hora} Si quieres seguir ahora, recarga crédito en tu cuenta de OpenRouter: ` +
      'con 10 dólares, además, los mensajes gratis suben a 1000 por día.',
    enlace: { texto: 'Recargar crédito en OpenRouter', url: RECARGAR_OPENROUTER },
  };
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
