# Crear una situación con cualquier IA

talkia puede crear la situación por ti (botón **Crear una situación** en la página). Si
prefieres usar otra IA (ChatGPT, Claude, Gemini…), copia todo el bloque de abajo, cambia
la última línea por lo que quieres practicar y pega la respuesta en talkia:
**Crear una situación → ¿Ya tienes la ficha en JSON? → Revisar la ficha**.

Si instalaste talkia en tu computadora, también puedes guardar el JSON como archivo en
`clases/` (por ejemplo `clases/entrevista.json`, con `"id": "entrevista"`). Aparece solo
en la lista, sin tocar código.

---

```text
Diseña una situación de juego de roles para que un hispanohablante practique un idioma
hablando por voz con un personaje de IA. Responde solo con un objeto JSON, sin texto antes
ni después, con estos campos:

- "id": minúsculas, números y guiones (por ejemplo "entrevista-developer").
- "titulo": corto, en el idioma que se practica.
- "idioma": "fr" (francés) o "en" (inglés).
- "nivel": "A1", "A2", "B1", "B2", "C1" o "C2".
- "nombre_profesor": un nombre de pila común en un país donde se habla ese idioma.
- "rol_profesor": en español. Quién es el personaje, dónde está, su actitud y cómo habla
  (más simple en A1–A2, más natural en B2–C1).
- "rol_alumno": en español, breve. El papel de quien practica.
- "saludo_inicial": lo primero que dice el personaje, en el idioma que se practica. Abre la
  escena y deja que el alumno empiece por el primer objetivo.
- "objetivos": entre 3 y 6, en el orden natural de la conversación. Cada uno es
  { "id": "...", "meta": "...", "frases": ["..."] }:
  - "meta": en español, algo que el alumno dice o pregunta (no algo que hace el personaje).
    Se logra en uno o dos turnos.
  - "frases": 1 a 3 ejemplos de lo que podría decir el alumno, en el idioma, adecuados al nivel.
  - "id": una o dos palabras en minúsculas, sin acentos, unidas con guiones.
- "vocabulario": 5 a 10 palabras o expresiones útiles, en el idioma.

El personaje es quien atiende o conduce la escena (mesero, entrevistadora, recepcionista…);
el alumno hace el otro papel. La escena debe ser cotidiana y respetuosa.

Quiero practicar: [describe aquí la situación, el idioma y tu nivel]
```

---

## Ejemplo de respuesta

```json
{
  "id": "au-cafe",
  "titulo": "Au café",
  "idioma": "fr",
  "nivel": "A1",
  "nombre_profesor": "Julien",
  "rol_profesor": "Mesero de un café en París, amable y paciente. Habla despacio y con frases cortas.",
  "rol_alumno": "Cliente",
  "saludo_inicial": "Bonjour ! Bienvenue au Café de Flore. Vous êtes combien ?",
  "objetivos": [
    { "id": "saludar", "meta": "Saludar al mesero", "frases": ["Bonjour", "Bonsoir"] },
    { "id": "bebida", "meta": "Pedir una bebida", "frases": ["Je voudrais un café", "Un thé, s'il vous plaît"] },
    { "id": "comida", "meta": "Pedir algo de comer", "frases": ["Un croissant", "Je prends..."] },
    { "id": "precio", "meta": "Preguntar el precio", "frases": ["C'est combien ?"] },
    { "id": "cuenta", "meta": "Pedir la cuenta", "frases": ["L'addition, s'il vous plaît"] }
  ],
  "vocabulario": ["un café", "un thé", "un croissant", "l'addition", "s'il vous plaît", "merci"]
}
```

## Límites que revisa talkia

- Cada texto: entre 1 y 400 caracteres.
- Objetivos: de 1 a 8 (lo recomendado es 3 a 6); frases por objetivo: de 1 a 6.
- Vocabulario: hasta 20.
- Los `id` de los objetivos no se repiten.

Si algo no cumple, talkia te dice qué campo corregir.
