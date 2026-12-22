// Panel de la IA (se abre tocando la pastilla de arriba):
//   - Qué modelo da vida al personaje. Solo los que ofrece el servidor (/api/config).
//   - Con cuenta propia de OpenRouter: mensajes gratis que quedan hoy, lo gastado y el crédito.
import { nombreModelo } from './api.js';
import { cuandoSeRenueva, dolares, proximaMedianocheUTC, textoGratis } from './avisos.js';
import { verCuenta } from './openrouter.js';

const GUARDADO = 'modelo'; // el modelo elegido, en este navegador
const ESPERA_MS = 10_000; // mínimo entre dos consultas automáticas de la cuenta

/** leerClave: la key de OpenRouter de la persona. alDesconectar: olvidarla. */
export function crearPanelIA({ leerClave, alDesconectar }) {
  const $ = (id) => document.getElementById(id);
  const el = {
    boton: $('ia-info'),
    texto: $('ia-texto'),
    gratis: $('ia-gratis'),
    dialogo: $('panel-ia'),
    campo: $('campo-modelo'),
    selector: $('modelo-ia'),
    cuenta: $('cuenta-openrouter'),
    servidor: $('cuenta-servidor'),
    bloqueGratis: $('bloque-gratis'),
    quedan: $('gratis-quedan'),
    de: $('gratis-de'),
    barra: $('gratis-barra'),
    renueva: $('gratis-renueva'),
    hoy: $('gasto-hoy'),
    mes: $('gasto-mes'),
    filaCredito: $('fila-credito'),
    credito: $('credito'),
    estado: $('cuenta-estado'),
    desconectar: $('desconectar'),
    cerrar: $('cerrar-panel-ia'),
  };
  let ia; // /api/config
  let conectada = false; // la persona usa su propia cuenta de OpenRouter
  let modeloUsado; // el que respondió el último turno
  let datos = null; // lo que devolvió verCuenta()
  let ultimaConsulta = 0;

  /** El modelo elegido, si el servidor todavía lo ofrece. undefined = automático. */
  const elegido = () => {
    const guardado = localStorage.getItem(GUARDADO);
    return ia?.modelos?.includes(guardado) ? guardado : undefined;
  };

  function llenarSelector() {
    const modelos = ia?.modelos ?? [];
    el.campo.hidden = modelos.length < 2; // con un solo modelo no hay nada que elegir
    el.selector.replaceChildren(
      new Option('Automático (recomendado)', ''),
      ...modelos.map((m) => new Option(nombreModelo(m), m)),
    );
    el.selector.value = elegido() ?? '';
  }

  function pintarPastilla() {
    el.boton.hidden = !ia || (ia.conectar && !conectada);
    if (!ia) return;
    const modelo = nombreModelo(modeloUsado ?? elegido() ?? ia.modelo);
    el.texto.textContent = `${ia.nombre}: ${modelo}`;
    el.boton.title = `IA: ${ia.nombre}, ${modeloUsado ? 'respondió' : 'modelo'} ${modelo}, ` +
      `${conectada ? 'con tu cuenta' : 'con la cuenta del servidor'}. Toca para cambiar el modelo o ver tu gasto.`;
    const gratis = conectada && datos?.gratis;
    el.gratis.hidden = !gratis;
    if (!gratis) return;
    const { texto, nivel } = textoGratis(gratis.quedan);
    el.gratis.textContent = texto;
    el.gratis.dataset.nivel = nivel;
  }

  function pintarCuenta() {
    el.cuenta.hidden = !conectada;
    el.servidor.hidden = !ia || conectada;
    const gratis = datos?.gratis;
    el.bloqueGratis.hidden = !gratis;
    if (gratis) {
      const quedan = Math.max(0, gratis.quedan);
      el.quedan.textContent = quedan;
      el.de.textContent = `de ${gratis.limite} mensajes gratis te quedan hoy`;
      el.barra.max = gratis.limite;
      el.barra.value = quedan;
      el.renueva.textContent = `Se renuevan ${cuandoSeRenueva(proximaMedianocheUTC())}`;
    }
    el.hoy.textContent = datos ? dolares(datos.gastoHoy) : '…';
    el.mes.textContent = datos ? dolares(datos.gastoMes) : '…';
    el.filaCredito.hidden = datos?.credito == null;
    if (datos?.credito != null) el.credito.textContent = dolares(datos.credito);
  }

  /** Vuelve a leer la cuenta. Sin forzar, no más de una vez cada ESPERA_MS. */
  async function actualizar({ forzar = false } = {}) {
    if (!conectada || (!forzar && Date.now() - ultimaConsulta < ESPERA_MS)) return;
    ultimaConsulta = Date.now();
    if (!datos) el.estado.textContent = 'Leyendo tu cuenta…';
    try {
      datos = await verCuenta(leerClave());
      el.estado.textContent = '';
    } catch (error) {
      console.warn('No se pudo leer la cuenta de OpenRouter:', error.message);
      el.estado.textContent = 'No se pudo leer tu cuenta de OpenRouter. Intenta de nuevo en un momento.';
    }
    pintarPastilla();
    pintarCuenta();
  }

  el.boton.addEventListener('click', () => {
    llenarSelector();
    pintarCuenta();
    el.dialogo.showModal();
    actualizar({ forzar: true });
  });
  el.selector.addEventListener('change', () => {
    if (el.selector.value) localStorage.setItem(GUARDADO, el.selector.value);
    else localStorage.removeItem(GUARDADO);
    modeloUsado = undefined; // la pastilla muestra el elegido hasta el próximo turno
    pintarPastilla();
  });
  el.cerrar.addEventListener('click', () => el.dialogo.close());
  el.desconectar.addEventListener('click', () => {
    el.dialogo.close();
    alDesconectar();
  });

  return {
    elegido,
    actualizar,
    /** Llamar cuando cambia la config, la conexión o el modelo que respondió. */
    pintar(nuevaIA, { conectada: ahora, usado } = {}) {
      ia = nuevaIA;
      if (!ahora) datos = null;
      const recienConectada = ahora && !conectada;
      conectada = Boolean(ahora);
      if (usado !== undefined) modeloUsado = usado;
      pintarPastilla();
      if (recienConectada) actualizar({ forzar: true });
    },
  };
}
