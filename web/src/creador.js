// Creador de situaciones: la persona describe qué quiere practicar, la IA arma la ficha
// y aquí se revisa y edita antes de guardarla. También acepta una ficha en JSON pegada.
import { nombreModelo } from './api.js';
import { agregarEnlace, explicarError } from './avisos.js';
import { idNuevo, revisarFicha } from './situaciones.js';

const $ = (id) => document.getElementById(id);

/** "Pedir una bebida" → "pedir-una-bebida": un id válido para un objetivo. */
function aId(texto, usados) {
  const base =
    texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30).replace(/-+$/, '') ||
    'objetivo';
  let id = base;
  for (let n = 2; usados.has(id); n++) id = `${base}-${n}`;
  usados.add(id);
  return id;
}

const lineas = (texto) => texto.split('\n').map((l) => l.trim()).filter(Boolean);

/**
 * generar(pedido): pide la ficha al servidor ({ descripcion, idioma, nivel }) → { ficha, modelo }.
 * alGuardar(ficha): la ficha revisada. alSalir(): cancelar.
 */
export function crearCreador({ generar, alGuardar, alSalir }) {
  const ui = Object.fromEntries(
    ['pedido', 'descripcion', 'pedido-idioma', 'pedido-nivel', 'generar', 'pedido-aviso', 'json-ficha', 'importar',
      'editor', 'e-titulo', 'e-idioma', 'e-nivel', 'e-nombre', 'e-rol-profesor', 'e-rol-alumno', 'e-saludo',
      'e-objetivos', 'e-agregar', 'e-vocabulario', 'e-aviso', 'e-otra', 'e-origen'].map((id) => [id, $(id)]),
  );
  let id; // el de la ficha que se edita: se conserva al guardar de nuevo

  function avisar(donde, mensaje = '', enlace) {
    ui[donde].hidden = !mensaje;
    ui[donde].textContent = mensaje;
    if (enlace) agregarEnlace(ui[donde], enlace);
  }

  function mostrar(paso) {
    ui.pedido.hidden = paso !== 'pedido';
    ui.editor.hidden = paso !== 'editor';
    avisar('pedido-aviso');
    avisar('e-aviso');
    (paso === 'pedido' ? ui.descripcion : ui['e-titulo']).focus({ preventScroll: true });
    ui.editor.scrollIntoView({ block: 'start' });
  }

  function filaObjetivo({ meta = '', frases = [] } = {}) {
    const li = document.createElement('li');
    const metaEl = Object.assign(document.createElement('input'), {
      className: 'e-meta', value: meta, maxLength: 400, placeholder: 'Qué dice o pregunta el alumno (en español)',
    });
    const frasesEl = Object.assign(document.createElement('textarea'), {
      className: 'e-frases', value: frases.join('\n'), rows: 2, placeholder: 'Frases de ejemplo en el idioma, una por línea',
    });
    const quitar = Object.assign(document.createElement('button'), {
      type: 'button', className: 'enlace', textContent: 'Quitar',
    });
    metaEl.setAttribute('aria-label', 'Objetivo');
    frasesEl.setAttribute('aria-label', 'Frases de ejemplo, una por línea');
    quitar.addEventListener('click', () => li.remove());
    li.append(metaEl, frasesEl, quitar);
    return li;
  }

  /** Muestra una ficha en el editor. origen: de dónde salió, para mostrarlo ('' si ya era tuya). */
  function editar(ficha, origen = '') {
    id = ficha.id;
    ui['e-origen'].textContent = origen;
    ui['e-titulo'].value = ficha.titulo;
    ui['e-idioma'].value = ficha.idioma;
    ui['e-nivel'].value = ficha.nivel;
    ui['e-nombre'].value = ficha.nombre_profesor ?? '';
    ui['e-rol-profesor'].value = ficha.rol_profesor;
    ui['e-rol-alumno'].value = ficha.rol_alumno;
    ui['e-saludo'].value = ficha.saludo_inicial;
    ui['e-objetivos'].replaceChildren(...ficha.objetivos.map(filaObjetivo));
    ui['e-vocabulario'].value = ficha.vocabulario.join('\n');
    mostrar('editor');
  }

  /** Lo que hay en el editor, como ficha (sin validar). */
  function leer() {
    const usados = new Set();
    const nombre = ui['e-nombre'].value.trim();
    return {
      id,
      titulo: ui['e-titulo'].value,
      idioma: ui['e-idioma'].value,
      nivel: ui['e-nivel'].value,
      ...(nombre && { nombre_profesor: nombre }),
      rol_profesor: ui['e-rol-profesor'].value,
      rol_alumno: ui['e-rol-alumno'].value,
      saludo_inicial: ui['e-saludo'].value,
      objetivos: [...ui['e-objetivos'].children].map((li) => {
        const meta = li.querySelector('.e-meta').value.trim();
        return { id: aId(meta, usados), meta, frases: lineas(li.querySelector('.e-frases').value) };
      }),
      vocabulario: lineas(ui['e-vocabulario'].value),
    };
  }

  ui.pedido.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    const descripcion = ui.descripcion.value.trim();
    if (descripcion.length < 10) return avisar('pedido-aviso', 'Cuenta un poco más qué quieres practicar.');
    ui.generar.disabled = true;
    ui.generar.textContent = 'Creando… con IA gratis puede tardar hasta un minuto';
    avisar('pedido-aviso');
    try {
      const { ficha, modelo } = await generar({ descripcion, idioma: ui['pedido-idioma'].value, nivel: ui['pedido-nivel'].value });
      editar(ficha, modelo ? `La creó ${nombreModelo(modelo)}.` : '');
    } catch (error) {
      const { texto, enlace } = explicarError(error);
      avisar('pedido-aviso', texto, enlace);
    } finally {
      ui.generar.disabled = false;
      ui.generar.textContent = 'Crear con IA';
    }
  });

  ui.importar.addEventListener('click', () => {
    let datos;
    try {
      datos = JSON.parse(ui['json-ficha'].value.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, ''));
    } catch {
      return avisar('pedido-aviso', 'Eso no es un JSON válido. Copia la ficha completa, desde { hasta }.');
    }
    // Lo que la ficha no traiga sale de lo elegido arriba. El id siempre es nuevo: no pisa otra.
    const ficha = { idioma: ui['pedido-idioma'].value, nivel: ui['pedido-nivel'].value, ...datos, id: idNuevo() };
    const revisada = revisarFicha(ficha);
    if (!revisada.ok) return avisar('pedido-aviso', `La ficha tiene errores:\n${revisada.motivo}`);
    editar(revisada.ficha, 'La pegaste en JSON.');
  });

  ui['e-agregar'].addEventListener('click', () => {
    const fila = filaObjetivo();
    ui['e-objetivos'].append(fila);
    fila.querySelector('input').focus();
  });

  ui.editor.addEventListener('submit', (evento) => {
    evento.preventDefault();
    const revisada = revisarFicha(leer());
    if (!revisada.ok) return avisar('e-aviso', `Falta corregir algo:\n${revisada.motivo}`);
    alGuardar(revisada.ficha);
  });

  // Si cambia el nombre del personaje, cambia también en el saludo y en su descripción
  // ("Je suis Sophie" no puede quedar si ahora se llama Margaux).
  let nombreAntes = '';
  ui['e-nombre'].addEventListener('focus', () => (nombreAntes = ui['e-nombre'].value.trim()));
  ui['e-nombre'].addEventListener('change', () => {
    const nuevo = ui['e-nombre'].value.trim();
    if (!nombreAntes || !nuevo || nuevo === nombreAntes) return;
    const viejo = new RegExp(`(?<![\\p{L}-])${nombreAntes.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}-])`, 'gu');
    for (const campo of ['e-saludo', 'e-rol-profesor']) ui[campo].value = ui[campo].value.replace(viejo, nuevo);
    nombreAntes = nuevo;
  });

  ui['e-otra'].addEventListener('click', () => mostrar('pedido'));
  for (const boton of document.querySelectorAll('.cancelar-crear')) boton.addEventListener('click', alSalir);

  return {
    /** Abre el creador vacío. */
    abrir() {
      ui.descripcion.value = '';
      ui['json-ficha'].value = '';
      mostrar('pedido');
    },
    editar,
  };
}
