// "Conectar con OpenRouter": la persona entra a su cuenta y OpenRouter le da a talkia una key
// propia, que se guarda solo en este navegador. Método OAuth PKCE (openrouter.ai/docs, 2026-12-21):
//   1. Se inventa un secreto (verificador) y se manda a OpenRouter solo su huella (SHA-256).
//   2. OpenRouter devuelve a esta página con ?code=…
//   3. El código más el secreto se cambian por la key. Sin el secreto el código no sirve.

const GUARDADA = 'clave-openrouter';
const PENDIENTE = 'openrouter-pendiente'; // { verificador, estado } mientras se está en openrouter.ai

export const leerClave = () => localStorage.getItem(GUARDADA) ?? '';
export const olvidarClave = () => localStorage.removeItem(GUARDADA);

/**
 * Cuánto lleva gastado la persona y cuántos mensajes gratis le quedan hoy. Lo pide el navegador
 * directo a OpenRouter con la key de la persona (no pasa por el servidor de talkia).
 * → { gratis: { usados, limite, quedan } | null, gastoHoy, gastoMes, credito: número | null }
 */
export async function verCuenta(clave) {
  const pedir = async (ruta) => {
    const r = await fetch(`https://openrouter.ai/api/v1/${ruta}`, { headers: { authorization: `Bearer ${clave}` } });
    if (!r.ok) throw Object.assign(new Error(`OpenRouter respondió ${r.status}`), { status: r.status });
    return (await r.json()).data;
  };
  // El crédito puede no estar disponible para todas las keys: si falla, solo no se muestra.
  const [key, creditos] = await Promise.all([pedir('key'), pedir('credits').catch(() => null)]);
  const gratis = key.free_model_daily_requests;
  return {
    gratis: gratis ? { usados: gratis.used, limite: gratis.limit, quedan: gratis.remaining } : null,
    gastoHoy: key.usage_daily ?? 0,
    gastoMes: key.usage_monthly ?? 0,
    credito: creditos ? Math.max(0, creditos.total_credits - creditos.total_usage) : null,
  };
}

const base64url = (bytes) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const azar = () => base64url(crypto.getRandomValues(new Uint8Array(32)));

/** Lleva a openrouter.ai. Vuelve a esta misma página. */
export async function conectar() {
  const verificador = azar();
  const estado = azar(); // comprueba que la vuelta viene de este pedido
  sessionStorage.setItem(PENDIENTE, JSON.stringify({ verificador, estado }));
  const huella = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verificador));
  const url = new URL('https://openrouter.ai/auth');
  url.search = new URLSearchParams({
    callback_url: location.origin + location.pathname,
    code_challenge: base64url(huella),
    code_challenge_method: 'S256',
    key_label: 'talkia',
    state: estado,
  });
  location.assign(url);
}

/**
 * Llamar al cargar la página. Si se vuelve de openrouter.ai, cambia el código por la key.
 * Devuelve un mensaje de error para mostrar, o '' si todo bien o si no había nada que hacer.
 */
export async function terminarConexion() {
  const params = new URLSearchParams(location.search);
  const codigo = params.get('code');
  if (!codigo) return '';
  history.replaceState(null, '', location.pathname); // que el código no quede en la barra
  const pendiente = JSON.parse(sessionStorage.getItem(PENDIENTE) ?? 'null');
  sessionStorage.removeItem(PENDIENTE);
  if (!pendiente || params.get('state') !== pendiente.estado) {
    return 'La conexión con OpenRouter no empezó en esta página. Inténtalo de nuevo.';
  }
  try {
    const r = await fetch('https://openrouter.ai/api/v1/auth/keys', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code: codigo, code_verifier: pendiente.verificador, code_challenge_method: 'S256' }),
    });
    const { key } = await r.json();
    if (!r.ok || !key) throw new Error(`OpenRouter respondió ${r.status}`);
    localStorage.setItem(GUARDADA, key);
    return '';
  } catch (error) {
    console.error('No se pudo conectar con OpenRouter:', error);
    return 'No se pudo terminar la conexión con OpenRouter (el código vence en 10 minutos). Inténtalo de nuevo.';
  }
}
