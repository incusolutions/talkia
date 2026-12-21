# talkia

Practica conversaciones en francés o en inglés hablando con un personaje de IA, como
en una videollamada. El personaje se queda en la situación, te corrige sin interrumpir
y al final te da un resumen en español con tus errores y frases para practicar.

> En construcción. Hoy trae dos situaciones de ejemplo: pedir en un café de París
> (francés) y comprar un boleto en el metro de Londres (inglés). Vienen otros
> proveedores de IA (OpenRouter, Ollama) y un creador de situaciones para que cada
> persona practique lo que necesite: una entrevista de trabajo, hacer el check-in en
> un hotel, ir al médico.

## Cómo funciona

- **Tu voz no sale de tu computadora.** El micrófono (Silero VAD), la voz a texto
  (Earshot) y la voz del personaje (Piper) corren en tu navegador.
- **Solo el texto viaja** a un servidor Node, que guarda tu key y le pregunta a la IA.
- **El código lleva la clase, no el modelo:** el servidor sabe en qué objetivo vas y
  en cada turno le da a la IA solo ese objetivo.

## Requisitos

- Node 22 o más nuevo.
- Una key de [DeepSeek](https://platform.deepseek.com).
- Chrome o Edge en una computadora (la primera vez descarga unos 380 MB de modelos,
  que quedan guardados en el navegador, y 63 MB más si usas el otro idioma).

## Instalación

```bash
git clone <este repo> talkia
cd talkia
npm install
cp .env.example .env    # y pon tu key en DEEPSEEK_API_KEY
```

En una terminal arranca el servidor y en otra la página:

```bash
npm run simple
npm run web
```

Abre http://localhost:5173 y pulsa **Empezar llamada**. Usa audífonos para que el
micrófono no capte la voz del personaje.

## Crear una situación

Cada situación es un archivo JSON en `clases/`. Mira `clases/au-cafe.json` o
`clases/london-tube.json` como ejemplo: idioma (`"fr"` o `"en"`), personaje, saludo,
objetivos con frases esperadas y vocabulario. No hace
falta tocar código para agregar una nueva.

## Créditos y licencias

- Código: licencia MIT (ver `LICENSE`).
- Voz francesa: Piper `fr_FR-siwis-medium`, basada en el corpus SIWIS
  (Universidad de Edimburgo), CC BY 4.0.
- Voz inglesa: Piper `en_US-joe-medium`, CC0.
- Voz a texto: Earshot (Cohere Transcribe 2 Nano en ONNX), Apache 2.0; su código
  está copiado en `web/src/earshot/` con su licencia.
- Detección de voz: Silero VAD vía `@ricky0123/vad-web`.
