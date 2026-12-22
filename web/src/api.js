// Cliente del contrato HTTP. Sirve para cualquiera de las dos versiones del servidor.

// En desarrollo, Vite (5173) y el servidor (3001) son direcciones distintas. Ya compilada
// (npm run build), la página vive en la misma dirección que la API: Nginx manda /api al servidor.
export const SERVIDORES = import.meta.env.PROD
  ? [{ nombre: 'este sitio', url: '' }]
  : [
      { nombre: 'server-simple', url: 'http://localhost:3001' },
      { nombre: 'server-langgraph', url: 'http://localhost:3002' },
    ];
const urlPropia = import.meta.env.VITE_API_URL;
if (urlPropia) SERVIDORES.unshift({ nombre: urlPropia, url: urlPropia.replace(/\/$/, '') });

/** status es 0 cuando no se pudo conectar con el servidor. */
export class ErrorApi extends Error {
  constructor(status, mensaje, detalle = {}) {
    super(mensaje);
    this.status = status;
    this.detalle = detalle; // { codigo, limite, reinicio } en algunos errores
  }
}

let clave = ''; // key de OpenRouter de la persona, si conectó su cuenta

/** La key que va en cada petición. '' para no mandar ninguna. */
export const usarClave = (nueva) => (clave = nueva);

async function pedir(url, body) {
  let r;
  try {
    r = await fetch(url, {
      method: body ? 'POST' : 'GET',
      headers: {
        ...(body && { 'content-type': 'application/json' }),
        ...(clave && { authorization: `Bearer ${clave}` }),
      },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new ErrorApi(0, 'No hay conexión con el servidor. Revisa que esté encendido e intenta de nuevo.');
  }
  const datos = await r.json().catch(() => ({}));
  if (!r.ok) {
    const { error, ...detalle } = datos;
    throw new ErrorApi(r.status, error ?? `El servidor respondió con un error (${r.status}).`, detalle);
  }
  return datos;
}

/** origen: { claseId } para una clase de /clases, o { ficha } para una situación propia. */
export const crearSesion = (base, origen) => pedir(`${base}/api/sesiones`, origen);
/** → { ficha, modelo }: la situación creada y qué modelo de IA la creó. */
export const crearFicha = (base, pedido) => pedir(`${base}/api/situaciones`, pedido);
export const enviarTurno = (base, id, texto) => pedir(`${base}/api/sesiones/${id}/turnos`, { texto });
export const verEstado = (base, id) => pedir(`${base}/api/sesiones/${id}/estado`);
export const verConfig = (base) => pedir(`${base}/api/config`);

/** "nvidia/nemotron-3.5-super-vl:free" → "nemotron-3.5-super-vl (gratis)". */
export function nombreModelo(id) {
  if (!id) return '';
  const nombre = id.split('/').pop().replace(/:free$/, '');
  return id.endsWith(':free') ? `${nombre} (gratis)` : nombre;
}
