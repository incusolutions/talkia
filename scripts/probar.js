// Prueba una versión del servidor con DeepSeek real, usando solo el contrato HTTP.
//   npm run probar                              guion automático contra server-simple
//   npm run probar -- http://localhost:3002     el mismo guion contra otra versión
//   npm run chat                                conversar escribiendo
import readline from 'node:readline/promises';
import { parseArgs } from 'node:util';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    chat: { type: 'boolean', default: false },
    clase: { type: 'string', default: 'au-cafe' },
  },
});
const base = (positionals[0] ?? 'http://localhost:3001').replace(/\/$/, '');

async function pedir(ruta, body) {
  let r;
  try {
    r = await fetch(base + ruta, {
      method: body ? 'POST' : 'GET',
      headers: { 'content-type': 'application/json' },
      body: body && JSON.stringify(body),
    });
  } catch {
    console.error(`No hay servidor en ${base}. Inícialo en otra terminal (npm run simple).`);
    process.exit(1);
  }
  return { status: r.status, ...(await r.json()) };
}

async function abrir() {
  const r = await pedir('/api/sesiones', { claseId: values.clase });
  if (r.status !== 201) {
    console.error(r.error);
    process.exit(1);
  }
  console.log(`Profesor: ${r.saludo}\n`);
  return {
    decir: (texto) => pedir(`/api/sesiones/${r.sesionId}/turnos`, { texto }),
    estado: () => pedir(`/api/sesiones/${r.sesionId}/estado`),
  };
}

async function chat() {
  const sesion = await abrir();
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  rl.on('close', () => process.exit(0));
  while (true) {
    const texto = (await rl.question('Tú: ')).trim();
    if (!texto) continue;
    const r = await sesion.decir(texto);
    console.log(`Profesor: ${r.respuesta ?? `[${r.error}]`}\n`);
    if (r.terminado) {
      console.log(`--- Resumen ---\n${r.resumen}`);
      rl.close();
    }
  }
}

async function guion() {
  // Este guion es de la clase au-cafe. "espera" revisa el estado después del turno.
  const pasos = [
    { texto: 'Euh... bonjour monsieur', nota: 'saluda', espera: (e) => e.objetivoActual === 'bebida' },
    {
      texto: "Quel temps fait-il aujourd'hui ?",
      nota: 'fuera de tema: no avanza',
      espera: (e) => e.objetivoActual === 'bebida',
    },
    {
      texto: 'No entiendo, ¿cómo pido algo de tomar?',
      nota: 'español: recibe ayuda y no avanza',
      espera: (e) => e.objetivoActual === 'bebida' && e.nivelAyuda >= 1,
    },
    {
      texto: 'Je veux une café',
      nota: 'con error: avanza y lo anota',
      espera: (e) => e.objetivoActual === 'comida' && e.errores.length >= 1,
    },
    { texto: 'Je prends un croissant', nota: 'pide comida', espera: (e) => e.objetivoActual === 'precio' },
    { texto: "C'est combien ?", nota: 'pregunta el precio', espera: (e) => e.objetivoActual === 'cuenta' },
    {
      texto: "L'addition, s'il vous plaît",
      nota: 'pide la cuenta: termina',
      espera: (e, r) => e.objetivoActual === null && r.terminado && Boolean(r.resumen),
    },
  ];

  const sesion = await abrir();
  const tiempos = [];
  let fallos = 0;
  for (const { texto, nota, espera } of pasos) {
    const inicio = performance.now();
    const r = await sesion.decir(texto);
    const ms = Math.round(performance.now() - inicio);
    if (r.status !== 200) {
      console.error(`Error ${r.status}: ${r.error}`);
      process.exit(1);
    }
    const e = await sesion.estado();
    if (e.status !== 200) {
      console.error('El guion necesita /estado: inicia el servidor sin NODE_ENV=production.');
      process.exit(1);
    }
    if (!r.terminado) tiempos.push(ms);
    const bien = espera(e, r);
    if (!bien) fallos++;
    console.log(`Alumno:   ${texto}\nProfesor: ${r.respuesta}`);
    console.log(`${bien ? '✓' : '✗'} ${nota} (${ms} ms; objetivo: ${e.objetivoActual}, ayuda: ${e.nivelAyuda})\n`);
    if (r.terminado) {
      console.log(`Errores anotados:\n${e.errores.map((x) => `- ${x}`).join('\n')}\n\n--- Resumen ---\n${r.resumen}\n`);
      break;
    }
  }
  const media = Math.round(tiempos.reduce((a, b) => a + b, 0) / (tiempos.length || 1));
  console.log(`${pasos.length - fallos}/${pasos.length} pasos como se esperaba. Latencia media por turno: ${media} ms`);
  // El modelo varía entre ejecuciones: revisar un fallo leyendo la conversación.
  process.exitCode = fallos ? 1 : 0;
}

await (values.chat ? chat() : guion());
