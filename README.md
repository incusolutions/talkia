# talkia

Practica conversaciones en francés o en inglés hablando con un personaje de IA, como
en una videollamada. El personaje se queda en la situación, te corrige sin interrumpir
y al final te da un resumen en español con tus errores y frases para practicar.

Practica lo que necesites: describe la situación en español ("una entrevista de
trabajo como developer en París", "hacer el check-in en un hotel de Nueva York") y la
IA arma el personaje, el saludo, los objetivos y el vocabulario. Trae dos situaciones
de ejemplo: pedir en un café de París (francés) y comprar un boleto en el metro de
Londres (inglés).

**Pruébalo en línea:** [talkia.emiliodev.com](https://talkia.emiliodev.com) (conectas tu
propia cuenta gratis de OpenRouter en un clic).

![Una llamada completa en «Au café»: Julien saluda, el alumno pide en francés, los objetivos se marcan con lo que dijo y al final sale el resumen en español](docs/talkia.gif)

*Una clase completa, escrita en vez de hablada para el GIF. Va un poco más rápido que en la realidad.*

## Cómo funciona

- **Tu voz no sale de tu computadora.** El micrófono (Silero VAD), la voz a texto
  (Earshot) y la voz del personaje (Piper) corren en tu navegador.
- **Solo el texto viaja** a un servidor Node, que le pregunta a la IA.
- **El código lleva la clase, no el modelo:** el servidor sabe en qué objetivo vas y
  en cada turno le da a la IA solo ese objetivo.

## Requisitos

- Node 20 o más nuevo.
- Una cuenta de [OpenRouter](https://openrouter.ai), gratis. Los modelos «:free» no
  necesitan crédito: 50 mensajes al día.
  También sirve DeepSeek, o [Ollama](https://ollama.com) en tu computadora sin internet.
- Chrome o Edge en una computadora (la primera vez descarga unos 380 MB de modelos,
  que quedan guardados en el navegador, y 63 MB más si usas el otro idioma).

## Instalación

¿No programas, pero usas un asistente de IA como Claude Code, Codex o Cursor? Sigue
[`INSTALAR-CON-IA.md`](INSTALAR-CON-IA.md): le pegas un mensaje y él lo instala por ti.

```bash
git clone https://github.com/incusolutions/talkia.git
cd talkia
npm install
cp .env.example .env    # opcional: ver "Elegir la IA"
```

En una terminal arranca el servidor y en otra la página:

```bash
npm run simple
npm run web
```

Abre http://localhost:5173, pulsa **Conectar con OpenRouter**, entra a tu cuenta (o
créala gratis en el mismo paso, sin tarjeta) y luego **Empezar llamada**. Usa audífonos para que el micrófono no capte la voz del
personaje.

## Elegir la IA

| En el `.env` | Qué pasa |
|---|---|
| Nada | OpenRouter. Cada persona conecta su cuenta con el botón; su key se guarda solo en su navegador y el servidor la usa sin guardarla. |
| `OPENROUTER_API_KEY=…` | OpenRouter con esa cuenta para todas las clases; no aparece el botón. |
| `DEEPSEEK_API_KEY=…` | DeepSeek (`deepseek-flash`), si no hay key de OpenRouter. |
| `IA=ollama` | [Ollama](https://ollama.com) en tu computadora, sin key ni internet. Cambia el modelo con `MODELO=`. Experimental: todavía sin probar. |

Con OpenRouter, talkia usa solo modelos gratis y prueba el siguiente si uno está
saturado. Puedes cambiarlos con `MODELO=` (ver `.env.example`).

Al tocar la pastilla de la IA (arriba a la derecha) se abre un panel para elegir cuál de
esos modelos da vida al personaje. Con tu propia cuenta de OpenRouter, el panel muestra
además cuántos mensajes gratis te quedan hoy, a qué hora se renuevan, lo gastado y tu
crédito. La página lo consulta directo a OpenRouter con tu key; no pasa por el servidor.

## Crear una situación

- **En la página:** botón **Crear una situación**. Describe qué quieres practicar, elige
  idioma y nivel, revisa lo que arma la IA y guárdala. Se guarda en tu navegador.
- **Con la IA que prefieras:** sigue [`CREAR-CLASE.md`](CREAR-CLASE.md) y pega el JSON en
  la misma pantalla.
- **Como archivo:** cada situación de ejemplo es un JSON en `clases/` (mira
  `clases/au-cafe.json`). Un archivo nuevo ahí aparece en la lista sin tocar código.

## Subirlo a un servidor

[`DESPLEGAR.md`](DESPLEGAR.md) explica cómo ponerlo en un VPS con Nginx y HTTPS gratis.
En un servidor público, deja el `.env` sin keys: cada visitante conecta su propia cuenta
de OpenRouter.

## Créditos y licencias

- Código: licencia MIT (ver `LICENSE`).
- Voz francesa: Piper `fr_FR-siwis-medium`, basada en el corpus SIWIS
  (Universidad de Edimburgo), CC BY 4.0.
- Voz inglesa: Piper `en_US-joe-medium`, CC0.
- Voz a texto: Earshot (Cohere Transcribe 2 Nano en ONNX), Apache 2.0; su código
  está copiado en `web/src/earshot/` con su licencia.
- Detección de voz: Silero VAD vía `@ricky0123/vad-web`.
