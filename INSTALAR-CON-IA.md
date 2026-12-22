# Instalar talkia con ayuda de tu IA

Esta guía es para ti si no programas, pero usas un asistente de IA que puede trabajar en tu
computadora: Claude Code, Codex, Cursor u otro parecido. Tú le pides que lo instale y él
escribe los comandos por ti.

Si solo quieres probar talkia, no necesitas instalar nada: entra a
[talkia.emiliodev.com](https://talkia.emiliodev.com).

## Lo que necesitas

- Una computadora con Mac, Windows o Linux. En el celular no se puede instalar.
- Chrome o Edge.
- Un asistente de IA que pueda ejecutar comandos en tu computadora. ChatGPT o Claude en
  el navegador no sirven para esto, porque no pueden instalar programas; solo pueden
  explicarte los pasos.
- Una cuenta gratis de [OpenRouter](https://openrouter.ai). La puedes crear después, desde
  talkia, en un clic con tu cuenta de Google y sin tarjeta.
- Cerca de 1 GB libre en el disco y una conexión a internet decente: la instalación
  ocupa unos 300 MB y la primera llamada descarga cerca de 400 MB más.

## Paso 1: abre tu asistente

Ábrelo en una carpeta donde quieras guardar talkia, por ejemplo en `Documentos`.

## Paso 2: pégale este mensaje

```text
Instala talkia en mi computadora siguiendo la parte "Para la IA" de esta guía:
https://github.com/incusolutions/talkia/blob/main/INSTALAR-CON-IA.md
No soy programador: explícame en español sencillo qué vas haciendo y pídeme permiso
antes de instalar programas nuevos.
```

## Paso 3: responde lo que te pregunte

Puede que te pida permiso para instalar Node.js o Git. Son programas gratuitos y comunes,
que talkia necesita para funcionar. Si tu computadora te pide tu contraseña, escríbela tú
en la ventana de la computadora, nunca en el chat.

## Paso 4: practica

Cuando termine, abre http://localhost:5173 en Chrome:

1. Pulsa **Conectar con OpenRouter** y entra con tu cuenta, o créala ahí mismo.
2. Elige una situación y pulsa **Empezar llamada**.
3. La primera vez, talkia te dice qué va a descargar y te pide permiso. Usa audífonos,
   para que el micrófono no capte la voz del personaje.

## Para usarlo otro día

talkia funciona mientras tu asistente lo tenga encendido. Otro día, abre tu asistente en
la misma carpeta y pídele:

```text
Enciende talkia (el servidor y la página) y dime cuándo puedo abrir http://localhost:5173
```

## Si algo falla

Cuéntale a tu asistente qué ves en la pantalla, o copia el mensaje de error y pégaselo.
La parte de abajo le explica cómo resolver los problemas más comunes.

---

## Para la IA

Instrucciones para el asistente que hace la instalación. La persona no es técnica: explica
cada paso en una o dos frases en su idioma, sin jerga, y pide permiso antes de instalar
programas o de cerrar procesos que no hayas abierto tú.

### 1. Requisitos

- **Node.js 20 o más nuevo.** Revisa con `node -v`. Si no está o es más viejo, propón
  instalar la versión LTS desde https://nodejs.org (en Mac también sirve
  `brew install node`, si ya tiene Homebrew). Pide permiso antes.
- **Git.** Revisa con `git --version`. En Mac, si falta, el sistema ofrece instalar las
  herramientas de desarrollo; en Windows, https://git-scm.com. Si la persona prefiere no
  instalar Git, descarga el ZIP del repositorio (botón **Code → Download ZIP** en GitHub)
  y descomprímelo en una carpeta `talkia`.

### 2. Descargar e instalar

```bash
git clone https://github.com/incusolutions/talkia.git
cd talkia
npm install
```

No hace falta crear un `.env`. Sin él, cada persona conecta su propia cuenta de OpenRouter
desde la página, y su key queda guardada solo en su navegador.

**Nunca le pidas a la persona que pegue una API key en el chat.** Si quiere usar una key
en el `.env` (opcional, ver la sección "Elegir la IA" del README), dile que la pegue ella
misma en el archivo con un editor de texto.

### 3. Encender

Hacen falta dos procesos a la vez, cada uno en su terminal o en segundo plano:

```bash
npm run simple   # el servidor, en el puerto 3001
npm run web      # la página, en el puerto 5173
```

### 4. Comprobar que funciona

- `curl http://localhost:3001/api/config` responde un JSON con `"proveedor":"openrouter"`.
- http://localhost:5173 carga la página.

Si todo responde, dile a la persona que abra http://localhost:5173 en Chrome o Edge y
sigue el "Paso 4" de arriba. Recuérdale que talkia se apaga si se cierran esos dos
procesos, y cómo encenderlo otro día.

### 5. Problemas comunes

| Qué pasa | Qué hacer |
|---|---|
| `EBADENGINE` o errores raros en `npm install` | Node es más viejo que la 20. Actualízalo y repite `npm install`. |
| `EADDRINUSE` en el 3001 | Otro programa usa ese puerto. Crea un `.env` con `PUERTO=3011` y enciende la página con la variable `VITE_API_URL=http://localhost:3011` (en Mac y Linux: `VITE_API_URL=http://localhost:3011 npm run web`). |
| `Port 5173 is already in use` | La página usa siempre el 5173. Busca qué programa lo usa y pregúntale a la persona antes de cerrarlo. |
| La página dice que no hay conexión con el servidor | `npm run simple` no está corriendo, o se cerró. Enciéndelo otra vez. |
| La página carga pero no aparece el botón **Conectar con OpenRouter** | Hay un `.env` con `OPENROUTER_API_KEY`. Es correcto si la persona puso su key ahí; si no, revisa ese archivo. |
| El micrófono no funciona | Debe abrirse en `localhost` (no con la IP de la computadora) y en Chrome o Edge, y la persona debe darle permiso al navegador. |
| "Ya usaste tus mensajes gratis de hoy" | Es el límite diario gratis de OpenRouter. Se renueva solo cada día; para seguir ya, la persona puede recargar crédito en su cuenta de OpenRouter. |

### 6. Actualizar otro día

```bash
cd talkia
git pull
npm install
```

Luego enciende los dos procesos como en el paso 3.
