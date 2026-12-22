/** Error con un estado HTTP y un mensaje que se puede mostrar al alumno. */
export class ErrorClase extends Error {
  constructor(status, mensaje, opciones) {
    super(mensaje, opciones);
    this.name = this.constructor.name;
    this.status = status;
  }
}

export class ClaseNoEncontrada extends ErrorClase {
  constructor(claseId) {
    super(404, `No existe la clase "${claseId}"`);
  }
}

export class SesionNoEncontrada extends ErrorClase {
  constructor() {
    super(404, 'La sesión no existe o ya venció');
  }
}

export class ClaseTerminada extends ErrorClase {
  constructor() {
    super(409, 'La clase ya terminó');
  }
}

/** Con OpenRouter sin key en el .env, cada persona debe conectar su cuenta. */
export class FaltaConectar extends ErrorClase {
  constructor() {
    super(401, 'Conecta tu cuenta de OpenRouter para empezar.');
  }
}

// Errores del proveedor que el alumno puede resolver, con el estado que se devuelve.
const CONOCIDOS = {
  // 401: el navegador borra su conexión y vuelve a mostrar el botón de conectar.
  401: 'La IA rechazó la key: no es válida o fue revocada. Vuelve a conectar tu cuenta.',
  402: 'Tu cuenta no tiene crédito para este modelo. Usa uno gratis (los que terminan en ":free").',
  429: 'Llegaste al límite de mensajes por minuto de la IA (OpenRouter gratis: 20 por minuto). Espera un minuto y vuelve a intentar.',
};

/** Medianoche UTC siguiente, en milisegundos: cuando OpenRouter renueva los mensajes gratis. */
const proximaMedianocheUTC = (ahora = Date.now()) => {
  const d = new Date(ahora);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
};

/**
 * Si el 429 es el límite diario de modelos gratis de OpenRouter, { limite, reinicio } (reinicio en ms).
 * OpenRouter lo dice en el mensaje ("free-models-per-day") y manda X-RateLimit-* en la respuesta
 * o dentro de error.metadata.headers.
 */
export function limiteDiario(causa) {
  if (causa?.status !== 429) return null;
  const texto = `${causa.message ?? ''} ${JSON.stringify(causa.error ?? '')}`;
  if (!/per-day|per day/i.test(texto)) return null;
  const cabeceras = causa.error?.metadata?.headers ?? {};
  const leer = (nombre) => Number(causa.headers?.get?.(nombre) ?? cabeceras[nombre] ?? cabeceras[nombre.toLowerCase()]) || null;
  return {
    limite: leer('X-RateLimit-Limit'),
    reinicio: leer('X-RateLimit-Reset') ?? proximaMedianocheUTC(),
  };
}

/** La IA no respondió (red, key, saldo…). El turno no se guarda y se puede repetir. */
export class ModeloNoDisponible extends ErrorClase {
  constructor(causa) {
    // Un 429 puede ser tu límite diario, el de por minuto, o el modelo gratis saturado para todos.
    const diario = limiteDiario(causa);
    const saturado = causa?.status === 429 && /upstream/i.test(JSON.stringify(causa?.error ?? ''));
    const conocido = diario
      ? `Ya usaste tus ${diario.limite ?? 50} mensajes gratis de hoy en OpenRouter. Se renuevan mañana, ` +
        'o puedes recargar crédito en tu cuenta de OpenRouter para seguir ahora.'
      : saturado
        ? 'Los modelos gratis están saturados en este momento. Espera un minuto y vuelve a intentar.'
        : CONOCIDOS[causa?.status];
    super(
      conocido ? causa.status : 502,
      conocido ?? 'El profesor no está disponible en este momento. Intenta de nuevo.',
      { cause: causa },
    );
    // La página arma con esto un aviso con la hora local y el enlace para recargar.
    if (diario) this.detalle = { codigo: 'sin-gratis-hoy', ...diario };
  }
}
