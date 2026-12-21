// Todo lo que cambia según el idioma que se practica. La ficha dice cuál con "idioma".
// Este archivo no importa nada: lo usan el servidor (prompts) y la página (voz y oído).
//
// Para agregar un idioma hace falta una entrada aquí, una voz de Piper con licencia
// libre y que Earshot lo entienda.

// Versión fija del repositorio de voces, para que una voz no cambie sola.
const VOCES = 'https://huggingface.co/rhasspy/piper-voices/resolve/fec14c5593f04daee96577858146fbe02efa85b3';

export const IDIOMAS = {
  fr: {
    nombre: 'francés',
    // Lo que dice el personaje si la IA falla dos veces seguidas.
    respaldo: "Pardon, je n'ai pas bien entendu. Vous pouvez répéter, s'il vous plaît ?",
    // Dudas al hablar que la transcripción deja y no son errores.
    muletillas: '"euh"',
    // Cómo empieza una pista de nivel 2.
    pista: 'Vous pouvez dire : …',
    // Ejemplo de respuesta en otra escena (una panadería), para el formato de salida.
    ejemplo: {
      respuesta: 'Très bien, vous voudriez une baguette. Et avec ceci ?',
      objetivo_cumplido: true,
      error: "Dijo 'je veux une baguette'; más cortés: 'je voudrais une baguette'.",
      nivel_ayuda: 0,
    },
    // Ejemplo de ficha para el creador de situaciones (sin id, idioma ni nivel).
    ejemploFicha: {
      titulo: 'À la pharmacie',
      nombre_profesor: 'Camille',
      rol_profesor: 'Farmacéutica de un barrio de Lyon, atenta y tranquila. Hace preguntas cortas para entender qué le pasa al cliente.',
      rol_alumno: 'Turista con dolor de cabeza',
      saludo_inicial: 'Bonjour ! Je peux vous aider ?',
      objetivos: [
        { id: 'sintoma', meta: 'Explicar qué te duele', frases: ["J'ai mal à la tête", "J'ai mal à la gorge"] },
        { id: 'medicamento', meta: 'Pedir algo para el dolor', frases: ['Vous avez quelque chose contre le mal de tête ?'] },
        { id: 'dosis', meta: 'Preguntar cuántas veces al día se toma', frases: ['Combien de fois par jour ?'] },
      ],
      vocabulario: ["j'ai mal à…", 'un comprimé', 'le paracétamol', 'par jour', 'une ordonnance'],
    },
    // Voz "siwis": mujer, francés de Francia, ~63 MB.
    voz: `${VOCES}/fr/fr_FR/siwis/medium/fr_FR-siwis-medium.onnx`,
    prueba: 'Bonjour.', // primera frase, para que la voz arranque antes de la clase
  },
  en: {
    nombre: 'inglés',
    respaldo: "Sorry, I didn't quite catch that. Could you say it again, please?",
    muletillas: '"uh", "um"',
    pista: 'You can say: …',
    ejemplo: {
      respuesta: 'Sure, one loaf of bread. Anything else?',
      objetivo_cumplido: true,
      error: "Dijo 'I want a bread'; más natural y cortés: 'I'd like a loaf of bread'.",
      nivel_ayuda: 0,
    },
    ejemploFicha: {
      titulo: 'Checking in at the hotel',
      nombre_profesor: 'Sarah',
      rol_profesor: 'Recepcionista de un hotel en Nueva York, amable y eficiente. Confirma los datos con frases cortas.',
      rol_alumno: 'Huésped que llega con una reserva',
      saludo_inicial: 'Good evening! Welcome to the Park Hotel. Do you have a reservation?',
      objetivos: [
        { id: 'reserva', meta: 'Decir que tienes una reserva y a nombre de quién', frases: ['Yes, I have a reservation under García'] },
        { id: 'noches', meta: 'Confirmar cuántas noches te quedas', frases: ["I'm staying for three nights"] },
        { id: 'desayuno', meta: 'Preguntar a qué hora es el desayuno', frases: ['What time is breakfast?'] },
      ],
      vocabulario: ['a reservation', 'a single room', 'check-out', 'breakfast', 'the key card'],
    },
    // Voz "joe": hombre, inglés de Estados Unidos, CC0, ~63 MB.
    voz: `${VOCES}/en/en_US/joe/medium/en_US-joe-medium.onnx`,
    prueba: 'Hello.',
  },
};

export const CODIGOS_IDIOMA = Object.keys(IDIOMAS);
