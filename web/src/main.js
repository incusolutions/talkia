import '@fontsource-variable/cabin';
import '@fontsource/kalam/400.css';
import './estilos.css';
import { IDIOMAS } from '@talkia/shared/idiomas';
import { agregarEnlace, explicarError } from './avisos.js';
import { SERVIDORES, crearFicha, crearSesion, enviarTurno, nombreModelo, usarClave, verConfig, verEstado } from './api.js';
import { crearCreador } from './creador.js';
import { MB_OIDO, MB_PROGRAMAS, MB_VOZ } from './modelos.js';
import { crearOido, mensajeDeError, oidoPorDescargar, pedirPermiso } from './oido.js';
import { conectar, leerClave, olvidarClave, terminarConexion } from './openrouter.js';
import { borrarSituacion, exportarSituaciones, guardarSituacion, importarSituaciones, leerSituaciones } from './situaciones.js';
import { crearVoz, pareceEspanol, vozGuardada } from './voz.js';

// Las mismas fichas que usa el servidor: una clase nueva aparece sola.
const EJEMPLOS = Object.values(import.meta.glob('../../clases/*.json', { eager: true, import: 'default' }));
let propias = leerSituaciones(); // las que creó esta persona (en su navegador)
const todas = () => [...EJEMPLOS, ...propias];
const esPropia = (f) => propias.some((p) => p.id === f.id);

const $ = (id) => document.getElementById(id);
const ui = Object.fromEntries(
  ['app', 'pantalla', 'nombre-profesor', 'papel-profesor', 'reloj', 'estado', 'avatar', 'inicial', 'subtitulos',
    'sub-alumno', 'sub-texto', 'oir', 'yo', 'dispositivos', 'microfonos', 'campo-altavoz', 'altavoces', 'controles',
    'microfono', 'con-subtitulos', 'con-teclado', 'colgar', 'formulario', 'texto', 'aviso', 'mision', 'mision-cabecera', 'mision-titulo',
    'mision-detalle', 'empezar', 'final', 'resumen', 'repetir', 'titulo', 'nivel', 'panel', 'situaciones', 'galeria', 'cuenta',
    'objetivos', 'mensajes', 'servidor', 'datos', 'conexion', 'conectar', 'ia-info', 'ia-texto', 'desconectar', 'crear',
    'mis-acciones', 'nueva-situacion', 'editar-situacion', 'borrar-situacion', 'confirmar-borrar', 'confirmar-texto',
    'si-borrar', 'no-borrar', 'mis-archivo', 'exportar', 'archivo-importar', 'mis-aviso', 'preparar', 'preparar-titulo',
    'preparar-texto', 'descargas', 'preparar-nota', 'preparar-acciones', 'descargar', 'por-escrito', 'cancelar-preparar'].map((id) => [id, $(id)]),
);

let ficha = todas().find((f) => f.id === localStorage.getItem('clase')) ?? EJEMPLOS[0];
let servidor = SERVIDORES[0].url;
let ia; // lo que dice /api/config: { proveedor, nombre, modelo, conectar }
let medidas = {}; // { estado, msOido, msTurno, msVoz } para el panel de depuración
let ocupada = false; // hay una petición en curso
let oidoPendiente = ''; // lo que el alumno dijo mientras tanto
let sesion; // { id, cumplidos, frases: lo que dijo el alumno al lograr cada objetivo }
let ultimo = ''; // lo último que dijo el personaje, para "Oír de nuevo"
let avisos = { voz: '', oido: '' }; // lo que se muestra en la etiqueta de estado
let reloj; // intervalo del contador de la llamada
let sinVoz = false; // empezó por escrito sin descargar la voz
const mb = (bytes) => Math.round(bytes / 1e6);

/** Crea un elemento. El texto va con textContent: nunca se interpreta como HTML. */
function crear(etiqueta, clase, texto, idioma) {
  const el = document.createElement(etiqueta);
  if (clase) el.className = clase;
  if (texto !== undefined) el.textContent = texto;
  if (idioma) el.lang = idioma;
  return el;
}

/** Nombre y papel del profesor. La ficha puede no traer nombre: se usa su papel. */
function profesor() {
  const papel = ficha.rol_profesor.split(/[.,]/)[0].trim(); // "Mesero de un café en París"
  const nombre = ficha.nombre_profesor ?? papel;
  return { nombre, papel, inicial: nombre[0].toUpperCase() };
}

// ---------- Fases: sala (antes de llamar), llamada, final ----------

function ponerFase(fase) {
  ui.app.dataset.fase = fase;
  const enLlamada = fase === 'llamada';
  ui.mision.hidden = ui['mision-cabecera'].hidden = fase !== 'sala';
  ui.crear.hidden = fase !== 'crear';
  ui.pantalla.parentElement.hidden = ui.panel.hidden = fase === 'crear'; // el creador ocupa su lugar
  ui.situaciones.hidden = fase === 'llamada' || fase === 'crear'; // en la llamada no se cambia de situación
  ui['mis-aviso'].hidden = true;
  ui['confirmar-borrar'].hidden = true;
  ui.final.hidden = fase !== 'final';
  ui.dispositivos.hidden = fase !== 'sala';
  ui.controles.hidden = ui.yo.hidden = !enLlamada;
  ui.reloj.hidden = fase === 'sala';
  ui.reloj.classList.toggle('terminada', fase === 'final');
  ui.formulario.hidden = !enLlamada || ui['con-teclado'].ariaPressed !== 'true';
  pintarSubtitulos();
  if (!enLlamada) {
    clearInterval(reloj);
    ui.avatar.classList.remove('hablando', 'pensando');
  }
}

function pintarSala() {
  const { nombre, papel, inicial } = profesor();
  const total = ficha.objetivos.length;
  ui['nombre-profesor'].textContent = nombre;
  ui['papel-profesor'].textContent = nombre === papel ? ficha.titulo : papel;
  ui.inicial.textContent = inicial;
  ui.titulo.textContent = ficha.titulo;
  ui.nivel.textContent = ficha.nivel;
  const idioma = IDIOMAS[ficha.idioma].nombre;
  ui['mision-titulo'].textContent = `Llama a ${nombre} y logra ${total} ${total === 1 ? 'objetivo' : 'objetivos'} en ${idioma}`;
  ui.texto.placeholder = `Escribe en ${idioma}`;
  ui.texto.labels[0].textContent = `Tu respuesta en ${idioma}`;
  ui['mision-detalle'].textContent =
    `Tu papel: ${ficha.rol_alumno[0].toLowerCase()}${ficha.rol_alumno.slice(1)}. Habla con naturalidad; si te trabas, dilo en español y te ayudará.`;
  sesion = undefined;
  voz.callar();
  oido.apagar();
  ui.mensajes.replaceChildren();
  ui.datos.replaceChildren();
  medidas = {};
  avisar();
  ponerFase('sala');
  pintarObjetivos();
}

// ---------- Pintar ----------

function pintarObjetivos(desde = Infinity) {
  const { cumplidos, frases } = sesion ?? { cumplidos: 0, frases: [] };
  const total = ficha.objetivos.length;
  ui.cuenta.textContent = sesion ? `${cumplidos} de ${total}` : total;
  ui.objetivos.replaceChildren(
    ...ficha.objetivos.map(({ meta }, i) => {
      const li = crear('li', i < cumplidos ? 'cumplido' : '');
      li.dataset.numero = i + 1;
      if (sesion && i === cumplidos) li.setAttribute('aria-current', 'step');
      li.append(crear('span', 'meta', meta));
      if (i < cumplidos) li.append(crear('span', i >= desde ? 'frase nueva' : 'frase', frases[i], ficha.idioma));
      return li;
    }),
  );
}

function pintarDatos(cambios) {
  medidas = { ...medidas, ...cambios };
  const { estado, msOido, msTurno, msVoz } = medidas;
  if (!estado) return;
  if (estado.modelo) pintarIA(estado.modelo); // el que respondió de verdad (puede ser uno de respaldo)
  const filas = {
    'Objetivo actual': estado.objetivoActual ?? 'ninguno, todos cumplidos',
    'Nivel de ayuda': estado.nivelAyuda,
    Turnos: estado.turnos,
    ...(estado.modelo && { 'Modelo de IA': estado.modelo }),
    ...(msOido && { 'Voz a texto': `${msOido} ms` }),
    ...(msTurno && { 'Espera de la respuesta': `${msTurno} ms` }),
    ...(msVoz && { 'Espera de la voz': `${msVoz} ms` }),
    'Errores anotados': estado.errores.join('\n') || 'ninguno',
  };
  ui.datos.replaceChildren(
    ...Object.entries(filas).flatMap(([k, v]) => [crear('dt', '', k), crear('dd', '', v)]),
  );
}

/** La ayuda en español no se lee en voz alta: se muestra aunque los subtítulos estén apagados. */
function pintarSubtitulos() {
  const activos = ui['con-subtitulos'].ariaPressed === 'true';
  ui.subtitulos.hidden = ui.app.dataset.fase !== 'llamada' || !(activos || ui['sub-texto'].lang === 'es');
}

function pintarEstado(cambios) {
  avisos = { ...avisos, ...cambios };
  ui.estado.textContent = [avisos.voz, avisos.oido].filter(Boolean).join('\n');
}

/** Agrega una línea a la transcripción. */
function transcribir(quien, texto, idioma) {
  const linea = crear('div', `linea ${quien === 'Tú' ? 'alumno' : ''}`);
  linea.append(crear('b', '', quien), crear('p', '', texto, idioma));
  ui.mensajes.append(linea);
  ui.mensajes.scrollTop = ui.mensajes.scrollHeight;
  return linea;
}

/** Lo que dice el personaje: va a los subtítulos, a la transcripción y a la voz. */
function mostrarProfesor(texto) {
  const espanol = pareceEspanol(texto);
  ultimo = texto;
  ui['sub-texto'].textContent = texto;
  ui['sub-texto'].lang = espanol ? 'es' : ficha.idioma;
  ui['sub-texto'].classList.remove('pensando');
  ui.oir.hidden = espanol || sinVoz; // la voz es francesa o inglesa: no lee el español
  ui.avatar.classList.remove('pensando');
  pintarSubtitulos();
  transcribir(profesor().nombre, texto, espanol ? 'es' : ficha.idioma);
  voz.hablar(texto);
}

/** Con OpenRouter sin key en el servidor, la persona conecta su cuenta antes de llamar. */
function pintarConexion() {
  const falta = Boolean(ia?.conectar && !leerClave());
  ui.conexion.hidden = !falta;
  ui.empezar.hidden = falta;
  pintarIA();
}

/** Con qué IA habla el personaje: proveedor, modelo y de quién es la key. */
function pintarIA(modeloUsado) {
  const conectada = Boolean(ia?.conectar && leerClave());
  ui['ia-info'].hidden = !ia || (ia.conectar && !conectada);
  ui.desconectar.hidden = !conectada;
  if (!ia) return;
  const modelo = nombreModelo(modeloUsado ?? ia.modelo);
  const cuenta = conectada ? 'tu cuenta' : 'key del servidor';
  // Corto en la barra; la frase completa al pasar el mouse
  ui['ia-texto'].textContent = `${ia.nombre}: ${modelo}, ${cuenta}`;
  ui['ia-info'].title = `IA: ${ia.nombre}, ${modeloUsado ? 'respondió' : 'modelo'} ${modelo}, ${conectada ? 'con tu cuenta' : 'con la key del servidor'}.`;
}

async function cargarConfig() {
  try {
    ia = await verConfig(servidor);
  } catch {
    ia = undefined; // servidor apagado: el error se verá al empezar
  }
  pintarConexion();
}

/** La IA rechazó la key (revocada o vencida): se olvida y vuelve el botón de conectar. */
function soltarClave() {
  olvidarClave();
  usarClave('');
  pintarConexion();
}

function avisar(mensaje, enlace) {
  ui.aviso.hidden = !mensaje;
  ui.aviso.textContent = mensaje ?? '';
  if (enlace) agregarEnlace(ui.aviso, enlace);
}

/** Un error del servidor, explicado (sin mensajes gratis: hasta cuándo y cómo recargar). */
function avisarError(error) {
  const { texto, enlace } = explicarError(error);
  avisar(texto, enlace);
}

function ocupar(ocupado) {
  ocupada = ocupado;
  for (const el of document.querySelectorAll('.enviar, #empezar, #repetir, select')) el.disabled = ocupado;
  ui.texto.readOnly = ocupado; // readOnly conserva el foco; disabled lo perdería
}

function arrancarReloj() {
  const inicio = Date.now();
  const pintar = () => {
    const s = Math.floor((Date.now() - inicio) / 1000);
    ui.reloj.textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  };
  clearInterval(reloj);
  pintar();
  reloj = setInterval(pintar, 1000);
}

// ---------- Clase ----------

/** Pide el estado al servidor y actualiza los objetivos y la depuración. */
async function actualizarEstado(texto, msTurno) {
  let estado;
  try {
    estado = await verEstado(servidor, sesion.id);
  } catch {
    return; // si falla, la clase sigue: solo no se marcan los objetivos en este turno
  }
  const antes = sesion.cumplidos;
  sesion.cumplidos =
    estado.objetivoActual === null
      ? ficha.objetivos.length
      : ficha.objetivos.findIndex((o) => o.id === estado.objetivoActual);
  for (let i = antes; i < sesion.cumplidos; i++) sesion.frases[i] = texto;
  pintarObjetivos(antes);
  pintarDatos({ estado, msTurno });
}

// ---------- Preparar la llamada: qué se descarga (con permiso) y cómo va ----------

let preparacion = 0; // cambia al empezar o cancelar; descarta lo que llegue de antes

/** Nombre de la voz: "La voz de Julien", o "La voz del personaje" si la ficha no trae nombre. */
const nombreVoz = () => (ficha.nombre_profesor ? `La voz de ${ficha.nombre_profesor}` : 'La voz del personaje');

function filaDescarga(id, nombre, para, detalle) {
  const li = crear('li', 'descarga');
  li.dataset.parte = id;
  const texto = crear('div', 'descarga-texto');
  texto.append(crear('strong', '', nombre), crear('span', 'descarga-para', para));
  const barra = crear('progress', 'descarga-barra');
  barra.hidden = true;
  li.append(texto, crear('span', 'descarga-estado', detalle), barra);
  return li;
}

/** estado: 'esperando' | 'bajando' | 'preparando' | 'lista' | 'fallo'. Sin parte, la barra se mueve sola. */
function pintarDescarga(id, estado, detalle, parte) {
  const li = ui.descargas.querySelector(`[data-parte="${id}"]`);
  if (!li) return;
  li.dataset.estado = estado;
  li.querySelector('.descarga-estado').textContent = detalle;
  const barra = li.querySelector('progress');
  barra.hidden = estado !== 'bajando' && estado !== 'preparando';
  if (parte === undefined) barra.removeAttribute('value');
  else barra.value = parte;
}

function abrirPreparar(acciones) {
  ui['preparar-acciones'].hidden = !acciones;
  // Modal: el resto de la página queda bloqueado mientras está abierto
  if (!ui.preparar.open) ui.preparar.showModal();
  ui.empezar.disabled = ui.repetir.disabled = true;
}

function cerrarPreparar() {
  if (ui.preparar.open) ui.preparar.close();
  ui.empezar.disabled = ui.repetir.disabled = false;
}

/** Empezar llamada: revisa qué falta. Si falta algo, dice qué es y pide permiso antes de bajarlo. */
async function prepararLlamada() {
  voz.desbloquear(); // dentro del clic: el navegador solo deja sonar audio así
  const mio = ++preparacion;
  avisar();
  ui.empezar.disabled = ui.repetir.disabled = true;
  const [conVoz, bytesOido] = await Promise.all([
    vozGuardada(ficha.idioma),
    oidoPorDescargar().catch(() => MB_OIDO * 1e6), // si no se puede revisar, se avisa igual
  ]);
  ui.empezar.disabled = ui.repetir.disabled = false;
  if (mio !== preparacion) return;
  if (conVoz && !bytesOido) return descargarYEmpezar();

  ui['preparar-titulo'].textContent = 'Antes de tu primera llamada';
  ui['preparar-texto'].textContent = 'Para hablar por voz, talkia descarga en tu navegador:';
  ui.descargas.replaceChildren(
    ...(conVoz ? [] : [filaDescarga('voz', nombreVoz(), 'Para que oigas al personaje.', `${MB_VOZ} MB`)]),
    ...(bytesOido
      ? [filaDescarga('oido', 'El oído', 'Convierte tu voz en texto aquí mismo: tu audio no sale de tu computadora.', `${mb(bytesOido)} MB`)]
      : []),
  );
  const total = (conVoz ? 0 : MB_VOZ) + mb(bytesOido) + MB_PROGRAMAS;
  ui['preparar-nota'].textContent =
    `En total, unos ${total} MB con los programas que los hacen funcionar. Es solo la primera vez: ` +
    'después quedan guardados en este navegador. Con wifi tarda de 1 a 3 minutos.';
  abrirPreparar(true);
  ui.descargar.focus({ preventScroll: true });
}

/** Baja y prepara la voz y el oído, pide el micrófono, y empieza la llamada cuando todo está listo. */
async function descargarYEmpezar() {
  const mio = ++preparacion;
  sinVoz = false;
  voz.preparar(ficha.idioma);
  ui['preparar-titulo'].textContent = 'Preparando la llamada';
  ui['preparar-texto'].textContent = `${profesor().nombre} te saludará cuando todo esté listo.`;
  ui['preparar-nota'].textContent = '';
  ui.descargas.replaceChildren(
    filaDescarga('microfono', 'El micrófono', 'Para que puedas hablar.', 'Esperando tu permiso'),
    filaDescarga('voz', nombreVoz(), 'Para que oigas al personaje.', 'Preparando…'),
    filaDescarga('oido', 'El oído', 'Para entender lo que dices.', 'Después del micrófono'),
  );
  pintarDescarga('voz', 'preparando', 'Preparando…');
  abrirPreparar(false);

  const vozLista = voz.cuandoEsteLista().then(
    () => (pintarDescarga('voz', 'lista', 'Lista'), true),
    () => (pintarDescarga('voz', 'fallo', 'No cargó: tendrás subtítulos'), false),
  );

  let problema = ''; // se muestra en la llamada si algo no funcionó
  let conOido = false;
  try {
    await pedirPermiso(ui.microfonos.value);
    pintarDescarga('microfono', 'lista', 'Listo');
  } catch (error) {
    problema = mensajeDeError(error);
    pintarDescarga('microfono', 'fallo', 'Sin permiso');
    pintarDescarga('oido', 'fallo', 'No hace falta: seguirás por escrito');
  }
  if (mio !== preparacion) return;
  if (!problema) {
    pintarDescarga('oido', 'bajando', 'Revisando…');
    conOido = await oido
      .precargar((hecho, total) => {
        if (mio !== preparacion) return;
        if (hecho < total) pintarDescarga('oido', 'bajando', `${mb(hecho)} de ${mb(total)} MB`, hecho / total);
        else pintarDescarga('oido', 'preparando', 'Preparando… unos segundos');
      })
      .then(
        () => (pintarDescarga('oido', 'lista', 'Listo'), true),
        () => {
          problema = 'No se pudo cargar el oído. Sigue por escrito o prueba de nuevo más tarde.';
          pintarDescarga('oido', 'fallo', 'No cargó: seguirás por escrito');
          return false;
        },
      );
  }
  await vozLista;
  if (mio !== preparacion) return;

  cerrarPreparar();
  ui.microfono.ariaPressed = String(conOido);
  ui.microfono.title = conOido ? 'Silenciar el micrófono' : 'Activar el micrófono';
  await empezar();
  if (!conOido) {
    abrirTeclado(true);
    if (problema) avisar(problema);
  }
}

/** Sin descargar nada: con subtítulos y teclado. La voz suena solo si ya estaba guardada. */
async function empezarPorEscrito() {
  preparacion++;
  cerrarPreparar();
  ui.microfono.ariaPressed = 'false';
  ui.microfono.title = 'Activar el micrófono';
  sinVoz = !(await vozGuardada(ficha.idioma));
  if (!sinVoz) voz.preparar(ficha.idioma);
  await empezar();
  abrirTeclado(true);
}

function cancelarPreparar() {
  preparacion++;
  voz.cancelarCarga();
  oido.cancelarCarga();
  cerrarPreparar();
  ui.empezar.focus({ preventScroll: true });
}

async function empezar() {
  medidas = {};
  oidoPendiente = '';
  ocupar(true);
  avisar();
  try {
    const { sesionId, saludo } = await crearSesion(servidor, esPropia(ficha) ? { ficha } : { claseId: ficha.id });
    sesion = { id: sesionId, cumplidos: 0, frases: [] };
    ui.mensajes.replaceChildren();
    ui['sub-alumno'].hidden = true;
    ponerFase('llamada');
    arrancarReloj();
    mostrarProfesor(saludo);
    pintarObjetivos();
    if (ui.microfono.ariaPressed === 'true') encenderMicrofono();
    await actualizarEstado();
  } catch (error) {
    if (error.status === 401) soltarClave();
    avisarError(error);
  } finally {
    ocupar(false);
  }
}

/** Un turno completo, escrito o hablado. */
async function decir(texto) {
  const id = sesion.id;
  voz.callar();
  ocupar(true);
  avisar();
  ui['sub-alumno'].textContent = texto;
  ui['sub-alumno'].hidden = false;
  ui['sub-texto'].textContent = '…';
  ui['sub-texto'].classList.add('pensando');
  ui.oir.hidden = true;
  ui.avatar.classList.add('pensando');
  const linea = transcribir('Tú', texto, ficha.idioma);
  const inicio = performance.now();
  try {
    const { respuesta, terminado, resumen } = await enviarTurno(servidor, id, texto);
    if (sesion?.id !== id) return; // colgó mientras esperaba
    const ms = Math.round(performance.now() - inicio);
    mostrarProfesor(respuesta);
    await actualizarEstado(texto, ms);
    if (terminado) return terminar(resumen);
  } catch (error) {
    if (sesion?.id !== id) return;
    // El servidor no guardó el turno: se devuelve el texto para reintentar por escrito.
    linea.remove();
    ui['sub-alumno'].hidden = true;
    mostrarUltimo();
    avisarError(error);
    if (error.status === 401) soltarClave();
    if ([401, 404, 409].includes(error.status)) return colgar(error.message); // hay que empezar otra
    ui.texto.value = texto;
    abrirTeclado(true);
  } finally {
    ocupar(false);
  }

  if (oidoPendiente && sesion?.id === id) {
    const siguiente = oidoPendiente;
    oidoPendiente = '';
    decir(siguiente);
  }
}

/** Vuelve a dejar en los subtítulos lo último que dijo el personaje. */
function mostrarUltimo() {
  ui['sub-texto'].textContent = ultimo;
  ui['sub-texto'].classList.remove('pensando');
  ui.avatar.classList.remove('pensando');
  ui.oir.hidden = ui['sub-texto'].lang === 'es' || sinVoz;
}

function terminar(resumen) {
  oido.apagar();
  ui.resumen.textContent = resumen;
  ui.reloj.textContent = `Llamada terminada, ${ui.reloj.textContent}`;
  ponerFase('final');
  pintarEstado({ oido: '' });
  ui.repetir.focus({ preventScroll: true });
}

/** Cuelga antes de terminar. La voz se corta; la sesión del servidor caduca sola. */
function colgar(mensaje) {
  pintarSala();
  if (mensaje) avisar(mensaje);
}

function abrirTeclado(abierto) {
  ui['con-teclado'].ariaPressed = String(abierto);
  ui.formulario.hidden = !abierto || ui.app.dataset.fase !== 'llamada';
  if (abierto) ui.texto.focus({ preventScroll: true });
}

// ---------- Voz ----------

const voz = crearVoz({
  alCambiar({ estado, parte }) {
    if (estado === 'cargando' && ui.preparar.open) {
      if (parte < 1) pintarDescarga('voz', 'bajando', `${Math.round(parte * MB_VOZ)} de ${MB_VOZ} MB`, parte);
      else pintarDescarga('voz', 'preparando', 'Preparando…');
    }
    pintarEstado({
      voz: {
        cargando:
          parte < 1
            ? `Cargando la voz: ${Math.floor(parte * 100)} %. La primera vez tarda más.`
            : 'Preparando la voz…',
        lista: '',
        fallo: 'No se pudo cargar la voz. Sigue con los subtítulos.',
      }[estado],
    });
  },
  alSonar: (msVoz) => pintarDatos({ msVoz }),
  alHablar: (sonando) => ui.avatar.classList.toggle('hablando', sonando),
});

// ---------- Micrófono ----------

let yaHablo = false; // la primera vez se explica que puede hablar cuando quiera

const oido = crearOido({
  alCambiar({ estado, parte, hecho, total, mensaje }) {
    const apagado = estado === 'apagado' || estado === 'fallo';
    if (estado === 'fallo') ui.microfono.ariaPressed = 'false';
    ui.microfono.classList.toggle('cargando', estado === 'cargando');
    ui.yo.classList.toggle('mudo', apagado);
    ui.yo.classList.toggle('hablando', estado === 'hablando');
    if (estado === 'hablando') yaHablo = true;
    pintarEstado({
      oido: {
        apagado: '',
        cargando:
          parte < 1
            ? `Descargando el oído: ${mb(hecho)} de ${mb(total)} MB. Solo la primera vez.`
            : 'Preparando el micrófono…',
        escuchando: yaHablo ? '' : 'Te escucho. Habla cuando quieras.',
        hablando: '',
        entendiendo: 'Entendiendo lo que dijiste…',
        fallo: mensaje,
      }[estado],
    });
  },
  alHablar: () => voz.callar(),
  alOir(texto, msOido) {
    pintarDatos({ msOido });
    if (!sesion || ui.app.dataset.fase !== 'llamada') return;
    if (ocupada) oidoPendiente = `${oidoPendiente} ${texto}`.trim();
    else decir(texto);
  },
});

function encenderMicrofono() {
  ui.microfono.ariaPressed = 'true';
  ui.microfono.title = 'Silenciar el micrófono';
  oido.encender({ microfono: ui.microfonos.value, idioma: ficha.idioma }).then(listarDispositivos);
}

// ---------- Micrófono y altavoz a elegir ----------

const puedeElegirAltavoz = 'setSinkId' in AudioContext.prototype;

/** Los nombres de los aparatos solo aparecen después de dar permiso al micrófono. */
async function listarDispositivos() {
  const lista = (await navigator.mediaDevices?.enumerateDevices().catch(() => [])) ?? [];
  const llenar = (select, tipo, predeterminado, guardado) => {
    const propios = lista.filter((d) => d.kind === tipo && d.deviceId && d.deviceId !== 'default' && d.label);
    select.replaceChildren(
      new Option(predeterminado, ''),
      ...propios.map((d) => new Option(d.label.replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)$/i, ''), d.deviceId)),
    );
    select.value = propios.some((d) => d.deviceId === guardado) ? guardado : '';
  };
  llenar(ui.microfonos, 'audioinput', 'Predeterminado', localStorage.getItem('microfono'));
  llenar(ui.altavoces, 'audiooutput', 'Predeterminado', localStorage.getItem('altavoz'));
  ui['campo-altavoz'].hidden = !puedeElegirAltavoz;
  voz.cambiarSalida(ui.altavoces.value);
}

// ---------- Eventos ----------

/** Llena "Otra clase": primero las de ejemplo y después las tuyas. */
/** La galería de situaciones: primero "Crear una situación", después las tuyas y las de ejemplo. */
function llenarClases() {
  const tarjeta = (c) => {
    const boton = crear('button', 'situacion');
    boton.type = 'button';
    boton.dataset.id = c.id;
    boton.ariaPressed = String(c.id === ficha.id);
    const etiquetas = crear('span', 'situacion-etiquetas');
    const idioma = IDIOMAS[c.idioma].nombre;
    etiquetas.append(crear('span', 'etiqueta', idioma[0].toUpperCase() + idioma.slice(1)), crear('span', 'etiqueta', c.nivel));
    if (esPropia(c)) etiquetas.append(crear('span', 'etiqueta tuya', 'Tuya'));
    const papel = c.rol_profesor.split(/[.,]/)[0].trim();
    boton.append(etiquetas, crear('strong', '', c.titulo, c.idioma), crear('span', 'situacion-sub', c.nombre_profesor ? `con ${c.nombre_profesor}` : papel));
    const li = crear('li');
    li.append(boton);
    return li;
  };
  ui.galeria.replaceChildren(ui['nueva-situacion'].parentElement, ...[...propias].reverse().map(tarjeta), ...EJEMPLOS.map(tarjeta));
  // Solo las tuyas se editan o borran; las de ejemplo son archivos de /clases.
  ui['editar-situacion'].hidden = ui['borrar-situacion'].hidden = !esPropia(ficha);
  ui.exportar.hidden = !propias.length; // no hay nada que exportar
  ui['confirmar-borrar'].hidden = true;
}

function elegir(nueva) {
  ficha = nueva;
  localStorage.setItem('clase', ficha.id);
  llenarClases();
  pintarSala();
}

const creador = crearCreador({
  generar: async (pedido) => {
    try {
      return await crearFicha(servidor, pedido);
    } catch (error) {
      if (error.status === 401) soltarClave();
      throw error;
    }
  },
  alGuardar: (nueva) => {
    propias = guardarSituacion(nueva);
    elegir(nueva);
  },
  alSalir: () => ponerFase('sala'),
});

llenarClases();
ui.servidor.append(...SERVIDORES.map((s) => new Option(s.nombre, s.url)));

ui.galeria.addEventListener('click', (evento) => {
  const elegida = todas().find((c) => c.id === evento.target.closest('.situacion')?.dataset.id);
  if (elegida && elegida.id !== ficha.id) elegir(elegida);
});
ui.servidor.addEventListener('change', () => {
  servidor = ui.servidor.value; // las sesiones no se comparten entre servidores
  pintarSala();
  cargarConfig();
});
ui.microfonos.addEventListener('change', () => localStorage.setItem('microfono', ui.microfonos.value));
ui.altavoces.addEventListener('change', () => {
  localStorage.setItem('altavoz', ui.altavoces.value);
  voz.cambiarSalida(ui.altavoces.value);
});
navigator.mediaDevices?.addEventListener('devicechange', listarDispositivos);

ui.microfono.addEventListener('click', () => {
  if (ui.microfono.ariaPressed === 'true') {
    ui.microfono.ariaPressed = 'false';
    ui.microfono.title = 'Activar el micrófono';
    oido.apagar();
  } else {
    voz.callar();
    encenderMicrofono();
  }
});
ui['con-subtitulos'].ariaPressed = String(localStorage.getItem('subtitulos') !== 'no');
ui['con-subtitulos'].addEventListener('click', () => {
  const activos = ui['con-subtitulos'].ariaPressed !== 'true';
  ui['con-subtitulos'].ariaPressed = String(activos);
  localStorage.setItem('subtitulos', activos ? 'si' : 'no');
  pintarSubtitulos();
});
ui['con-teclado'].addEventListener('click', () => abrirTeclado(ui['con-teclado'].ariaPressed !== 'true'));
ui.oir.addEventListener('click', () => {
  voz.preparar(ficha.idioma);
  voz.hablar(ultimo);
});
ui.colgar.addEventListener('click', () => colgar());
ui.conectar.addEventListener('click', () => conectar());
ui['nueva-situacion'].addEventListener('click', () => {
  ponerFase('crear');
  creador.abrir();
});
ui['editar-situacion'].addEventListener('click', () => {
  ponerFase('crear');
  creador.editar(ficha);
});
// Borrar pide confirmación en la misma página (sin ventanas del navegador).
ui['borrar-situacion'].addEventListener('click', () => {
  ui['confirmar-texto'].textContent = `¿Borrar «${ficha.titulo}»? No se puede deshacer.`;
  ui['confirmar-borrar'].hidden = false;
  ui['no-borrar'].focus();
});
ui['no-borrar'].addEventListener('click', () => (ui['confirmar-borrar'].hidden = true));

function avisarMis(texto) {
  ui['mis-aviso'].textContent = texto;
  ui['mis-aviso'].hidden = false;
}

// Exportar: descarga un archivo con todas tus situaciones.
ui.exportar.addEventListener('click', () => {
  const enlace = document.createElement('a');
  enlace.href = URL.createObjectURL(new Blob([exportarSituaciones()], { type: 'application/json' }));
  enlace.download = `talkia-situaciones-${new Date().toISOString().slice(0, 10)}.json`;
  enlace.click();
  URL.revokeObjectURL(enlace.href);
  avisarMis(`Exportaste ${propias.length === 1 ? '1 situación' : `${propias.length} situaciones`}.`);
});

// Importar: agrega las del archivo a las tuyas, sin borrar ninguna.
ui['archivo-importar'].addEventListener('change', async () => {
  const [archivo] = ui['archivo-importar'].files;
  ui['archivo-importar'].value = ''; // para poder elegir el mismo archivo otra vez
  if (!archivo) return;
  try {
    const { agregadas, repetidas, problemas } = importarSituaciones(await archivo.text());
    propias = leerSituaciones();
    llenarClases();
    const partes = [
      agregadas === 1 ? 'Se agregó 1 situación.' : `Se agregaron ${agregadas} situaciones.`,
      repetidas ? `${repetidas} ya las tenías.` : '',
      problemas.length ? `No se pudieron agregar:\n${problemas.join('\n')}` : '',
    ];
    avisarMis(partes.filter(Boolean).join(' '));
  } catch (error) {
    avisarMis(error.message);
  }
});
ui['si-borrar'].addEventListener('click', () => {
  propias = borrarSituacion(ficha.id);
  elegir(EJEMPLOS[0]);
});
ui.desconectar.addEventListener('click', soltarClave);
ui.empezar.addEventListener('click', prepararLlamada);
ui.repetir.addEventListener('click', prepararLlamada);
ui.descargar.addEventListener('click', descargarYEmpezar);
ui['por-escrito'].addEventListener('click', empezarPorEscrito);
ui['cancelar-preparar'].addEventListener('click', cancelarPreparar);
ui.preparar.addEventListener('cancel', (evento) => {
  evento.preventDefault(); // Esc: se cancela igual que con el botón
  cancelarPreparar();
});
ui.formulario.addEventListener('submit', (evento) => {
  evento.preventDefault();
  const texto = ui.texto.value.trim();
  if (!texto || ui.texto.readOnly) return;
  ui.texto.value = '';
  decir(texto);
});

for (const pestana of document.querySelectorAll('[role="tab"]')) {
  pestana.addEventListener('click', () => {
    for (const otra of document.querySelectorAll('[role="tab"]')) {
      const elegida = otra === pestana;
      otra.ariaSelected = String(elegida);
      $(otra.getAttribute('aria-controls')).hidden = !elegida;
    }
  });
}

listarDispositivos();
pintarSala();
usarClave(leerClave());
terminarConexion().then((mensaje) => {
  usarClave(leerClave());
  if (mensaje) avisar(mensaje);
  return cargarConfig();
});
