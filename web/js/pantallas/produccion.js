import { api, ApiError } from '../api.js';
import { el, vaciar, aviso, abrirDialogoConfirmacion, abrirDialogoMotivo, enlaceVolver, conEspera } from '../ui.js';
import { estadoVacio, estadoCarga, estadoError, paginador, TEXTO_ESPECIFICACION, TEXTO_ESTADO_DISENO, chipEstadoDiseno, selectorOrden, barraFiltros } from '../componentes.js';
import { marcarDestacarMateriales } from '../estado.js';

const MOTIVOS_RECHAZO = [
  'El diseño no cumple las medidas solicitadas',
  'Los colores no coinciden con lo pedido',
  'La resolución del archivo es insuficiente',
  'Falta información técnica para producir',
];

// Tarjeta de un archivo real de la propuesta: datos, botón para abrirlo completo y una vista
// previa en la misma pantalla (imagen o PDF), para decidir sin tener que adivinar qué se adjuntó.
function tarjetaArchivo(idDiseno, archivo) {
  const url = `/api/disenos/${idDiseno}/archivos/${archivo.archivoId}`;
  const tamanoKb = Math.round(archivo.tamanoBytes / 1024);
  const boton = el('a', { class: 'boton boton-secundario', href: url, target: '_blank', rel: 'noopener' }, '📄 Ver archivo completo');

  let previa = null;
  if (archivo.tipoMime === 'image/png' || archivo.tipoMime === 'image/jpeg') {
    previa = el('img', { class: 'vista-previa-archivo vista-previa-imagen', src: url, alt: `Vista previa de ${archivo.nombre}` });
  } else if (archivo.tipoMime === 'application/pdf') {
    previa = el('iframe', { class: 'vista-previa-archivo vista-previa-pdf', src: url, title: `Vista previa de ${archivo.nombre}` });
  }

  return el('article', { class: 'tarjeta-archivo' },
    el('div', { class: 'tarjeta-archivo-datos' },
      el('span', { class: 'tarjeta-archivo-nombre' }, archivo.nombre),
      el('span', { class: 'tarjeta-archivo-meta' }, `${archivo.tipoMime} · ${tamanoKb} KB`),
      boton,
    ),
    previa,
  );
}

// Fase A de la revisión de UX por perfil (Prompt 4, 05-12-2026): Producción señaló que no había
// forma de revisar una decisión ya tomada, solo lo pendiente. Se agrega una segunda pestaña
// ("Decididas") con su propio buscador, filtro por decisión y orden por fecha de decisión
// (GET /disenos/decididos, nuevo) — "recientes"/"antiguos" aquí no significan lo mismo que en el
// resto de la app (fecha de decisión, no de entrega ni de creación), así que usa su propio control
// de orden en vez del selectorOrden compartido, para no mostrar una ayuda que diga otra cosa.
const FILTROS_DECISION = [
  { clave: '', etiqueta: 'Todas' },
  { clave: 'APROBADO', etiqueta: 'Aprobadas' },
  { clave: 'RECHAZADO', etiqueta: 'Rechazadas' },
];

export function renderAprobaciones(main, sesion, irA) {
  let modo = 'PENDIENTES';
  const pestanas = el('div', { class: 'filtros-lista', role: 'group', 'aria-label': 'Pendientes o decididas' });
  const cuerpo = el('div');
  const contenedor = el('section', { class: 'contenedor' }, el('h1', {}, 'Aprobaciones'), pestanas, cuerpo);
  main.appendChild(contenedor);

  pintarPestanas();
  pintarCuerpo();

  function pintarPestanas() {
    vaciar(pestanas);
    for (const [clave, etiqueta] of [['PENDIENTES', 'Pendientes'], ['DECIDIDAS', 'Decididas']]) {
      const activo = modo === clave;
      const boton = el('button', { type: 'button', class: `boton boton-chip ${activo ? 'boton-primario' : 'boton-secundario'}`, 'aria-pressed': String(activo) }, etiqueta);
      boton.addEventListener('click', () => { if (modo !== clave) { modo = clave; pintarPestanas(); pintarCuerpo(); } });
      pestanas.appendChild(boton);
    }
  }

  function pintarCuerpo() {
    vaciar(cuerpo);
    if (modo === 'PENDIENTES') pintarPendientes(cuerpo);
    else pintarDecididas(cuerpo);
  }
}

function pintarPendientes(cuerpo) {
  const campoBusqueda = el('input', { id: 'buscar-aprobaciones', type: 'text', placeholder: 'Ej.: KT-2026-0005 o "poleras"' });
  let orden = 'entrega_proxima';
  const contador = el('p', { class: 'campo-ayuda' }, '');
  const ordenNodo = selectorOrden({ id: 'orden-aprobaciones', valor: orden, alCambiar: (v) => { orden = v; pagina = 1; cargar(); } });

  cuerpo.appendChild(
    barraFiltros(
      el('div', { class: 'campo' }, el('label', { for: 'buscar-aprobaciones' }, 'Buscar por código o descripción'), campoBusqueda),
      ordenNodo.campo,
    ),
  );
  cuerpo.appendChild(ordenNodo.ayuda);
  cuerpo.appendChild(contador);
  const listaNodo = el('div', { class: 'lista-trabajos' });
  const piePagina = el('div');
  cuerpo.appendChild(listaNodo);
  cuerpo.appendChild(piePagina);

  let pagina = 1;
  campoBusqueda.addEventListener('input', conEspera(() => { pagina = 1; cargar(); }));
  cargar();

  async function cargar() {
    vaciar(listaNodo);
    vaciar(piePagina);
    vaciar(contador);
    listaNodo.appendChild(estadoCarga());
    try {
      const busqueda = campoBusqueda.value.trim() ? `&busqueda=${encodeURIComponent(campoBusqueda.value.trim())}` : '';
      const { total, items } = await api.get(`/disenos/pendientes?pagina=${pagina}&limite=20&orden=${orden}${busqueda}`);
      vaciar(listaNodo);
      contador.textContent = total === 0 ? '' : `${total} propuesta${total === 1 ? '' : 's'} pendiente${total === 1 ? '' : 's'} de decisión`;
      if (!items.length) {
        listaNodo.appendChild(estadoVacio(campoBusqueda.value.trim()
          ? 'No hay propuestas pendientes que coincidan con la búsqueda.'
          : 'No hay propuestas esperando decisión.'));
        return;
      }
      for (const p of items) {
        const boton = el('a', { class: 'boton boton-primario', href: `#/disenos/${p.idDiseno}` }, 'Ver y decidir');
        listaNodo.appendChild(el('article', { class: 'tarjeta tarjeta-trabajo' },
          el('div', { class: 'tarjeta-trabajo-encabezado' }, el('span', { class: 'codigo-trabajo' }, p.codigo), el('span', { class: 'chip chip-aviso' }, `Versión ${p.version}`)),
          el('div', { class: 'tarjeta-trabajo-cuerpo' },
            el('p', { class: 'tarjeta-trabajo-descripcion' }, p.descripcion),
            el('p', { class: 'tarjeta-trabajo-meta' }, `${p.tipo} · ${p.cantidad} unidades · diseñó ${p.disenador}`),
          ),
          el('div', { class: 'tarjeta-trabajo-accion' }, boton),
        ));
      }
      piePagina.appendChild(paginador({ pagina, llena: pagina * 20 < total, alCambiar: (p) => { pagina = p; cargar(); } }));
    } catch {
      vaciar(listaNodo);
      listaNodo.appendChild(estadoError('No pudimos cargar las aprobaciones. Revisa tu conexión e inténtalo otra vez.', cargar));
    }
  }
}

function pintarDecididas(cuerpo) {
  const campoBusqueda = el('input', { id: 'buscar-decididas', type: 'text', placeholder: 'Ej.: KT-2026-0005 o "poleras"' });
  const selectDecision = el('select', { id: 'filtro-decision' }, ...FILTROS_DECISION.map((f) => el('option', { value: f.clave }, f.etiqueta)));
  const selectOrden = el('select', { id: 'orden-decididas' },
    el('option', { value: 'recientes' }, 'Decididas más recientemente'),
    el('option', { value: 'antiguos' }, 'Decididas hace más tiempo'));
  const ayudaOrden = el('p', { class: 'campo-ayuda' }, 'Ordenando por fecha de decisión, la más reciente primero.');
  const contador = el('p', { class: 'campo-ayuda' }, '');
  let orden = 'recientes';
  let pagina = 1;

  cuerpo.appendChild(
    barraFiltros(
      el('div', { class: 'campo' }, el('label', { for: 'buscar-decididas' }, 'Buscar por código o descripción'), campoBusqueda),
      el('div', { class: 'campo' }, el('label', { for: 'filtro-decision' }, 'Decisión'), selectDecision),
      el('div', { class: 'campo' }, el('label', { for: 'orden-decididas' }, 'Ordenar por'), selectOrden),
    ),
  );
  cuerpo.appendChild(ayudaOrden);
  cuerpo.appendChild(contador);
  const listaNodo = el('div', { class: 'lista-trabajos' });
  const piePagina = el('div');
  cuerpo.appendChild(listaNodo);
  cuerpo.appendChild(piePagina);

  campoBusqueda.addEventListener('input', conEspera(() => { pagina = 1; cargar(); }));
  selectDecision.addEventListener('change', () => { pagina = 1; cargar(); });
  selectOrden.addEventListener('change', () => {
    orden = selectOrden.value;
    ayudaOrden.textContent = orden === 'antiguos' ? 'Ordenando por fecha de decisión, la más antigua primero.' : 'Ordenando por fecha de decisión, la más reciente primero.';
    pagina = 1;
    cargar();
  });
  cargar();

  async function cargar() {
    vaciar(listaNodo);
    vaciar(piePagina);
    vaciar(contador);
    listaNodo.appendChild(estadoCarga());
    try {
      const busqueda = campoBusqueda.value.trim() ? `&busqueda=${encodeURIComponent(campoBusqueda.value.trim())}` : '';
      const decision = selectDecision.value ? `&decision=${selectDecision.value}` : '';
      const { total, items } = await api.get(`/disenos/decididos?pagina=${pagina}&limite=20&orden=${orden}${busqueda}${decision}`);
      vaciar(listaNodo);
      contador.textContent = total === 0 ? '' : `${total} decisión${total === 1 ? '' : 'es'} encontrada${total === 1 ? '' : 's'}`;
      if (!items.length) {
        listaNodo.appendChild(estadoVacio('No hay decisiones que coincidan con lo buscado.'));
        return;
      }
      for (const p of items) {
        listaNodo.appendChild(el('article', { class: 'tarjeta tarjeta-trabajo' },
          el('div', { class: 'tarjeta-trabajo-encabezado' },
            el('span', { class: 'codigo-trabajo' }, p.codigo),
            chipEstadoDiseno(p.decision),
            el('span', { class: 'chip chip-aviso' }, `Versión ${p.version}`),
          ),
          el('div', { class: 'tarjeta-trabajo-cuerpo' },
            el('p', { class: 'tarjeta-trabajo-descripcion' }, p.descripcion),
            el('p', { class: 'tarjeta-trabajo-meta' }, `${p.tipo} · diseñó ${p.disenador}`),
            el('p', { class: 'tarjeta-trabajo-meta' }, `Decidido por ${p.aprobador} el ${new Date(p.decidido_en).toLocaleString('es-CL')}`),
            p.motivo ? el('p', { class: 'tarjeta-trabajo-meta' }, `Motivo: ${p.motivo}`) : null,
          ),
          el('div', { class: 'tarjeta-trabajo-accion' }, el('a', { class: 'boton boton-secundario', href: `#/trabajos/${p.codigo}` }, 'Ver detalle e historial')),
        ));
      }
      piePagina.appendChild(paginador({ pagina, llena: pagina * 20 < total, alCambiar: (p) => { pagina = p; cargar(); } }));
    } catch {
      vaciar(listaNodo);
      listaNodo.appendChild(estadoError('No pudimos cargar el historial de decisiones. Revisa tu conexión e inténtalo otra vez.', cargar));
    }
  }
}

export function renderDecidirDiseno(main, sesion, idDiseno, irA) {
  const contenedor = el('section', { class: 'contenedor' }, enlaceVolver('#/aprobaciones'), el('h1', {}, 'Decidir propuesta'));
  main.appendChild(contenedor);
  cargar();

  async function cargar() {
    vaciar(contenedor);
    contenedor.appendChild(enlaceVolver('#/aprobaciones'));
    contenedor.appendChild(el('h1', {}, 'Decidir propuesta'));
    contenedor.appendChild(estadoCarga(4));
    try {
      const diseno = await api.get(`/disenos/${idDiseno}`);
      vaciar(contenedor);
      contenedor.appendChild(enlaceVolver('#/aprobaciones'));
      pintar(diseno);
    } catch {
      vaciar(contenedor);
      contenedor.appendChild(enlaceVolver('#/aprobaciones'));
      contenedor.appendChild(el('h1', {}, 'Decidir propuesta'));
      contenedor.appendChild(estadoError('No pudimos cargar la propuesta. Revisa tu conexión e inténtalo otra vez.', cargar));
    }
  }

  function pintar(diseno) {
    const propuesta = diseno.propuesta || {};
    contenedor.appendChild(el('h1', {}, `${diseno.codigo} — versión ${diseno.version}`));
    // Punto 4 de la revisión del equipo (19-11-2026): trazabilidad completa antes de decidir, no
    // solo después — a quién corresponde esta propuesta y quién la envió.
    contenedor.appendChild(el('p', { class: 'campo-ayuda' },
      `Solicitó: ${diseno.vendedor} (Vendedor) · Propuesta enviada por: ${diseno.disenador} (Diseño)`));
    // Fase B de la revisión de UX por perfil (Prompt 4, 06-12-2026): atajo a las etapas, materiales
    // e historial del trabajo (antes había que volver a "Aprobaciones", buscarlo de nuevo e
    // ingresar desde ahí, perdiendo de vista esta propuesta). Mejora de usabilidad, no corresponde
    // a ninguna HU.
    contenedor.appendChild(el('a', { class: 'boton boton-secundario', href: `#/trabajos/${diseno.codigo}` }, 'Ver detalle completo del trabajo'));

    if (propuesta.archivos?.length) {
      contenedor.appendChild(el('h2', {}, 'Archivos'));
      for (const a of propuesta.archivos) contenedor.appendChild(tarjetaArchivo(diseno.idDiseno, a));
    }
    const especificaciones = propuesta.especificaciones || {};
    if (Object.keys(especificaciones).length) {
      contenedor.appendChild(el('h2', {}, 'Especificaciones'));
      contenedor.appendChild(el('ul', { class: 'lista-reglas' }, ...Object.entries(especificaciones).map(([clave, valor]) => el('li', {}, `${TEXTO_ESPECIFICACION[clave] || clave}: ${Array.isArray(valor) ? valor.join(', ') : valor}`))));
    }
    if (propuesta.comentarios?.length) {
      contenedor.appendChild(el('h2', {}, 'Comentarios'));
      contenedor.appendChild(el('ul', { class: 'lista-reglas' }, ...propuesta.comentarios.map((c) => el('li', {}, c.texto))));
    }

    if (diseno.estado !== 'PENDIENTE') {
      contenedor.appendChild(aviso('info', `Esta versión ya tiene una decisión registrada (${TEXTO_ESTADO_DISENO[diseno.estado] || diseno.estado}).`));
      return;
    }

    const botonAprobar = el('button', { type: 'button', class: 'boton boton-primario' }, 'Aprobar');
    botonAprobar.addEventListener('click', async () => {
      const mensaje = diseno.primera_etapa
        ? `¿Aprobar la versión ${diseno.version} de ${diseno.codigo}? Pasa a producción: empieza la etapa "${diseno.primera_etapa}" (área ${diseno.primera_etapa_area}), visible para esa área en "Mis actividades".`
        : `¿Aprobar la versión ${diseno.version} de ${diseno.codigo}? Pasa a producción.`;
      const confirmado = await abrirDialogoConfirmacion({ titulo: 'Aprobar propuesta', mensaje, textoConfirmar: 'Aprobar' });
      if (!confirmado) return;
      await decidir('APROBADO');
    });

    const botonRechazar = el('button', { type: 'button', class: 'boton boton-peligro' }, 'Rechazar');
    botonRechazar.addEventListener('click', async () => {
      const motivo = await abrirDialogoMotivo({
        titulo: 'Rechazar propuesta',
        etiqueta: 'Motivo del rechazo',
        sugerencias: MOTIVOS_RECHAZO,
        textoConfirmar: 'Rechazar',
      });
      if (!motivo) return;
      // Punto 5 de la revisión del equipo (20-11-2026): el mensaje rechaza la PROPUESTA (una
      // versión), no a la persona que la envió — antes decía "Se rechazará a ${disenador}", como
      // si el rechazo fuera contra ella en vez de contra el diseño que mandó.
      const confirmado = await abrirDialogoConfirmacion({
        titulo: 'Confirmar rechazo',
        mensaje: `Se rechazará la versión ${diseno.version} de ${diseno.codigo}, enviada por ${diseno.disenador}; el trabajo vuelve a "En diseño" para que ${diseno.disenador} pueda retomarlo con una nueva versión. Motivo: "${motivo}".`,
        textoConfirmar: 'Rechazar',
        peligro: true,
      });
      if (!confirmado) return;
      await decidir('RECHAZADO', motivo);
    });

    contenedor.appendChild(el('div', { class: 'acciones-decision' }, botonAprobar, botonRechazar));

    async function decidir(decision, motivo) {
      try {
        await api.post(`/disenos/${idDiseno}/decision`, { decision, motivo });
        // Al detalle del trabajo (no de vuelta a la lista): ahí se ve de inmediato la etapa actual
        // en lenguaje claro y el historial con la decisión recién tomada (punto 2 + punto 4).
        // Fase A de la revisión de UX (Prompt 4, 05-12-2026): al aprobar, además, resalta de
        // inmediato la sección "Materiales" en ese detalle (el siguiente paso natural para Producción).
        if (decision === 'APROBADO') marcarDestacarMateriales(diseno.codigo);
        irA(`#/trabajos/${diseno.codigo}`);
      } catch (err) {
        const mensaje = err instanceof ApiError && err.status === 409 ? 'Esta versión ya tiene una decisión registrada.' : 'No pudimos registrar la decisión. Inténtalo otra vez.';
        contenedor.prepend(aviso('error', mensaje));
      }
    }
  }
}
