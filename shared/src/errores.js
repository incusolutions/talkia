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
  429: 'Llegaste al límite de mensajes de la IA (OpenRouter gratis: 20 por minuto y 50 al día sin crédito). Espera un poco y vuelve a intentar.',
};

/** La IA no respondió (red, key, saldo…). El turno no se guarda y se puede repetir. */
export class ModeloNoDisponible extends ErrorClase {
  constructor(causa) {
    // Un 429 puede ser tu límite diario o el modelo gratis saturado para todos.
    const saturado = causa?.status === 429 && /upstream/i.test(JSON.stringify(causa?.error ?? ''));
    const conocido = saturado
      ? 'Los modelos gratis están saturados en este momento. Espera un minuto y vuelve a intentar.'
      : CONOCIDOS[causa?.status];
    super(
      conocido ? causa.status : 502,
      conocido ?? 'El profesor no está disponible en este momento. Intenta de nuevo.',
      { cause: causa },
    );
  }
}
