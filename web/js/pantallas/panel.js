import { api } from '../api.js';
import { el, vaciar, etiquetaCampo, conEspera } from '../ui.js';
import { estadoVacio, estadoCarga, estadoError, chipEstado, selectorOrden, ordenarPorOpcion, barraFiltros } from '../componentes.js';

const GRUPOS = [
  { clave: 'ATRASADO', titulo: 'Atrasados' },
  { clave: 'EN_CURSO', titulo: 'En curso' },
  { clave: 'DETENIDO', titulo: 'Detenidos' },
  { clave: 'TERMINADO', titulo: 'Terminados' },
];

export function renderPanel(main, sesion, irA) {
  const contenedor = el('section', { class: 'contenedor' }, el('h1', {}, 'Panel general'));
  const tilesNodo = el('div', { class: 'panel-tiles' });
  // Fase A de la revisión de UX por perfil (Prompt 4, 05-12-2026): buscador por código o
  // descripción, además del filtro por área y el orden que ya existían.
  const campoBusqueda = el('input', { id: 'busqueda-panel', type: 'search', placeholder: 'Ej.: KT-2026-0005 o "poleras"' });
  const filtroArea = el('select', { id: 'filtro-area' }, el('option', { value: '' }, 'Todas las áreas'));
  let orden = 'entrega_proxima';
  const ordenNodo = selectorOrden({ id: 'orden-panel', valor: orden, alCambiar: (v) => { orden = v; pintarLista(); } });
  const listaNodo = el('div', { class: 'lista-trabajos' });
  contenedor.appendChild(tilesNodo);
  contenedor.appendChild(barraFiltros(
    el('div', { class: 'campo' }, etiquetaCampo('Buscar por código o descripción', { for: 'busqueda-panel', opcional: true }), campoBusqueda),
    el('div', { class: 'campo' }, el('label', { for: 'filtro-area' }, 'Filtrar por área'), filtroArea),
    ordenNodo.campo,
  ));
  contenedor.appendChild(ordenNodo.ayuda);
  contenedor.appendChild(listaNodo);
  main.appendChild(contenedor);

  let panel = null;
  let grupoActivo = 'ATRASADO';
  filtroArea.addEventListener('change', pintarLista);
  campoBusqueda.addEventListener('input', conEspera(cargar));
  cargar();

  async function cargar() {
    vaciar(tilesNodo);
    vaciar(listaNodo);
    listaNodo.appendChild(estadoCarga());
    try {
      const busqueda = campoBusqueda.value.trim() ? `?busqueda=${encodeURIComponent(campoBusqueda.value.trim())}` : '';
      panel = await api.get(`/panel${busqueda}`);
      if (!panel.totales.ATRASADO) grupoActivo = 'EN_CURSO';
      pintarTiles();
      poblarAreas();
      pintarLista();
    } catch {
      vaciar(tilesNodo);
      vaciar(listaNodo);
      listaNodo.appendChild(estadoError('No pudimos cargar el panel. Revisa tu conexión e inténtalo otra vez.', cargar));
    }
  }

  function pintarTiles() {
    vaciar(tilesNodo);
    for (const grupo of GRUPOS) {
      const boton = el('button', { type: 'button', class: `panel-tile${grupoActivo === grupo.clave ? ' panel-tile-activo' : ''}` },
        el('span', { class: 'panel-tile-total' }, String(panel.totales[grupo.clave] || 0)),
        el('span', { class: 'panel-tile-titulo' }, grupo.titulo),
      );
      boton.addEventListener('click', () => { grupoActivo = grupo.clave; pintarTiles(); pintarLista(); });
      tilesNodo.appendChild(boton);
    }
  }

  function poblarAreas() {
    const valorPrevio = filtroArea.value;
    vaciar(filtroArea);
    filtroArea.appendChild(el('option', { value: '' }, 'Todas las áreas'));
    const areas = [...new Set(Object.values(panel.grupos).flat().map((t) => t.area_responsable).filter(Boolean))].sort();
    for (const area of areas) filtroArea.appendChild(el('option', { value: area, selected: area === valorPrevio || undefined }, area));
  }

  function pintarLista() {
    vaciar(listaNodo);
    let filas = panel.grupos[grupoActivo] || [];
    if (filtroArea.value) filas = filas.filter((t) => t.area_responsable === filtroArea.value);
    filas = ordenarPorOpcion(filas, orden, { entrega: (t) => t.fecha_compromiso, creacion: (t) => t.creado_en });
    if (!filas.length) {
      listaNodo.appendChild(estadoVacio('No hay trabajos en este grupo.'));
      return;
    }
    listaNodo.appendChild(el('table', { class: 'tabla-simple' },
      el('thead', {}, el('tr', {}, el('th', {}, 'Código'), el('th', {}, 'Descripción'), el('th', {}, 'Tipo'), el('th', {}, 'Estado'), el('th', {}, 'Área'), el('th', {}, 'Días en etapa'), el('th', {}))),
      el('tbody', {}, ...filas.map((t) => el('tr', {},
        el('td', { 'data-label': 'Código' }, el('span', { class: 'codigo-trabajo' }, t.codigo)),
        el('td', { 'data-label': 'Descripción' }, t.descripcion),
        el('td', { 'data-label': 'Tipo' }, t.tipo),
        el('td', { 'data-label': 'Estado' }, chipEstado(t.estado)),
        el('td', { 'data-label': 'Área' }, t.area_responsable || '—'),
        el('td', { 'data-label': 'Días en etapa' }, String(t.dias_en_etapa ?? '—')),
        el('td', {}, el('a', { class: 'boton boton-secundario', href: `#/trabajos/${t.codigo}` }, 'Ver detalle')),
      ))),
    ));
  }
}
