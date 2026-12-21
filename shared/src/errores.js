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

/** DeepSeek no respondió (red, key, saldo…). El turno no se guarda y se puede repetir. */
export class ModeloNoDisponible extends ErrorClase {
  constructor(causa) {
    super(502, 'El profesor no está disponible en este momento. Intenta de nuevo.', { cause: causa });
  }
}
