// Cliente del contrato HTTP. Sirve para cualquiera de las dos versiones del servidor.

export const SERVIDORES = [
  { nombre: 'server-simple', url: 'http://localhost:3001' },
  { nombre: 'server-langgraph', url: 'http://localhost:3002' },
];
const urlPropia = import.meta.env.VITE_API_URL;
if (urlPropia) SERVIDORES.unshift({ nombre: urlPropia, url: urlPropia.replace(/\/$/, '') });

/** status es 0 cuando no se pudo conectar con el servidor. */
export class ErrorApi extends Error {
  constructor(status, mensaje) {
    super(mensaje);
    this.status = status;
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
  if (!r.ok) throw new ErrorApi(r.status, datos.error ?? `El servidor respondió con un error (${r.status}).`);
  return datos;
}

export const crearSesion = (base, claseId) => pedir(`${base}/api/sesiones`, { claseId });
export const enviarTurno = (base, id, texto) => pedir(`${base}/api/sesiones/${id}/turnos`, { texto });
export const verEstado = (base, id) => pedir(`${base}/api/sesiones/${id}/estado`);
export const verConfig = (base) => pedir(`${base}/api/config`);
