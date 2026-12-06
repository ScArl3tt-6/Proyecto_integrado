import { api, ApiError } from '../api.js';
import { el, vaciar, aviso, etiquetaCampo, describirErrorApi, conEspera } from '../ui.js';
import { tarjetaTrabajo, estadoVacio, estadoCarga, estadoError, paginador, TEXTO_ESTADO, selectorOrden, barraFiltros } from '../componentes.js';

const CAMPOS_NUEVA_SOLICITUD = { idTipo: 'Tipo de trabajo', descripcion: 'Descripción', cantidad: 'Cantidad', fechaCompromiso: 'Fecha comprometida' };

export function renderMisSolicitudes(main, sesion, irA) {
  // Fase A de la revisión de UX por perfil (Prompt 4, 05-12-2026): buscador por código/descripción
  // y rango de fecha de entrega comprometida, además del filtro por estado y el orden que ya existían.
  const campoBusqueda = el('input', { id: 'busqueda-mis-solicitudes', type: 'search', placeholder: 'Ej.: KT-2026-0005 o "poleras"' });
  const filtroEstado = el('select', { id: 'filtro-estado' }, el('option', { value: '' }, 'Todos los estados'),
    ...Object.entries(TEXTO_ESTADO).map(([valor, texto]) => el('option', { value: valor }, texto)));
  const campoFechaDesde = el('input', { id: 'fecha-desde-mis-solicitudes', type: 'date' });
  const campoFechaHasta = el('input', { id: 'fecha-hasta-mis-solicitudes', type: 'date' });
  const errorFechas = el('p', { class: 'campo-error', role: 'alert' });
  errorFechas.hidden = true;
  let orden = 'entrega_proxima';
  const ordenNodo = selectorOrden({ id: 'orden-mis-solicitudes', valor: orden, alCambiar: (v) => { orden = v; pagina = 1; cargar(); } });

  const contenedor = el('section', { class: 'contenedor' },
    el('div', { class: 'encabezado-pantalla' },
      el('h1', {}, 'Mis solicitudes'),
      el('a', { class: 'boton boton-primario', href: '#/nueva-solicitud' }, 'Nueva solicitud'),
    ),
    barraFiltros(
      el('div', { class: 'campo' }, etiquetaCampo('Buscar por código o descripción', { for: 'busqueda-mis-solicitudes', opcional: true }), campoBusqueda),
      el('div', { class: 'campo' }, el('label', { for: 'filtro-estado' }, 'Filtrar por estado'), filtroEstado),
      el('div', { class: 'campo' }, etiquetaCampo('Entrega desde', { for: 'fecha-desde-mis-solicitudes', opcional: true }), campoFechaDesde),
      el('div', { class: 'campo' }, etiquetaCampo('Entrega hasta', { for: 'fecha-hasta-mis-solicitudes', opcional: true }), campoFechaHasta),
      ordenNodo.campo,
    ),
    errorFechas,
    ordenNodo.ayuda,
  );
  const listaNodo = el('div', { class: 'lista-trabajos' });
  const piePagina = el('div');
  contenedor.appendChild(listaNodo);
  contenedor.appendChild(piePagina);
  main.appendChild(contenedor);

  let pagina = 1;
  campoBusqueda.addEventListener('input', conEspera(() => { pagina = 1; cargar(); }));
  filtroEstado.addEventListener('change', () => { pagina = 1; cargar(); });
  campoFechaDesde.addEventListener('change', () => { pagina = 1; cargar(); });
  campoFechaHasta.addEventListener('change', () => { pagina = 1; cargar(); });
  cargar();

  async function cargar() {
    vaciar(listaNodo);
    vaciar(piePagina);
    errorFechas.hidden = true;
    listaNodo.appendChild(estadoCarga());
    try {
      const busqueda = campoBusqueda.value.trim() ? `&busqueda=${encodeURIComponent(campoBusqueda.value.trim())}` : '';
      const filtro = filtroEstado.value ? `&estado=${filtroEstado.value}` : '';
      const fechaDesde = campoFechaDesde.value ? `&fechaDesde=${campoFechaDesde.value}` : '';
      const fechaHasta = campoFechaHasta.value ? `&fechaHasta=${campoFechaHasta.value}` : '';
      // Punto 9 de la revisión del equipo (19-11-2026): "Mis solicitudes" ya no se ve plana, pide
      // la línea de tiempo de etapas junto con el resto del listado.
      const trabajos = await api.get(`/trabajos?pagina=${pagina}&limite=20&conEtapas=true&orden=${orden}${busqueda}${filtro}${fechaDesde}${fechaHasta}`);
      vaciar(listaNodo);
      if (!trabajos.length) {
        listaNodo.appendChild(estadoVacio(pagina === 1 ? 'Todavía no registras solicitudes que coincidan con lo buscado.' : 'No hay más solicitudes.'));
      } else {
        for (const trabajo of trabajos) {
          const verDetalle = el('a', { class: 'boton boton-secundario', href: `#/trabajos/${trabajo.codigo}` }, 'Ver detalle');
          listaNodo.appendChild(tarjetaTrabajo(trabajo, { accion: verDetalle }));
        }
      }
      piePagina.appendChild(paginador({ pagina, llena: trabajos.length === 20, alCambiar: (p) => { pagina = p; cargar(); } }));
    } catch (err) {
      vaciar(listaNodo);
      if (err instanceof ApiError && err.status === 400) {
        errorFechas.textContent = 'La fecha "hasta" debe ser igual o posterior a la fecha "desde".';
        errorFechas.hidden = false;
      }
      listaNodo.appendChild(estadoError('No pudimos cargar tus solicitudes. Revisa tu conexión e inténtalo otra vez.', cargar));
    }
  }
}

export function renderNuevaSolicitud(main, sesion, irA) {
  const contenedorAviso = el('div');
  const campoTipo = el('select', { id: 'tipo', required: true, 'aria-describedby': 'tipo-error' }, el('option', { value: '' }, 'Selecciona un tipo'));
  const errorTipo = el('p', { class: 'campo-error', id: 'tipo-error', role: 'alert' });
  errorTipo.hidden = true;
  const campoDescripcion = el('input', { id: 'descripcion', type: 'text', required: true, minlength: 5, maxlength: 300, placeholder: 'Ej.: 40 poleras bordadas con logo del club', 'aria-describedby': 'descripcion-error' });
  const errorDescripcion = el('p', { class: 'campo-error', id: 'descripcion-error', role: 'alert' });
  errorDescripcion.hidden = true;
  const campoCantidad = el('input', { id: 'cantidad', type: 'number', required: true, min: 1, max: 100000, value: '1' });
  const hoy = new Date().toISOString().slice(0, 10);
  const campoFecha = el('input', { id: 'fecha', type: 'date', required: true, min: hoy, 'aria-describedby': 'fecha-error' });
  const errorFecha = el('p', { class: 'campo-error', id: 'fecha-error', role: 'alert' });
  errorFecha.hidden = true;
  const botonGuardar = el('button', { type: 'submit', class: 'boton boton-primario' }, 'Registrar solicitud');

  const form = el('form', { novalidate: true },
    contenedorAviso,
    el('div', { class: 'campo' }, etiquetaCampo('Tipo de trabajo', { for: 'tipo' }), campoTipo, errorTipo),
    el('div', { class: 'campo' }, etiquetaCampo('Descripción', { for: 'descripcion' }), campoDescripcion, errorDescripcion),
    el('div', { class: 'campo' }, etiquetaCampo('Cantidad', { for: 'cantidad' }), campoCantidad),
    el('div', { class: 'campo' }, etiquetaCampo('Fecha comprometida', { for: 'fecha' }), campoFecha, errorFecha),
    botonGuardar,
  );

  function limpiarErroresCampo() {
    for (const [input, nodo] of [[campoTipo, errorTipo], [campoDescripcion, errorDescripcion], [campoFecha, errorFecha]]) {
      input.removeAttribute('aria-invalid');
      nodo.hidden = true;
    }
  }
  function marcarErrorCampo(input, nodo, mensaje) {
    input.setAttribute('aria-invalid', 'true');
    nodo.textContent = mensaje;
    nodo.hidden = false;
  }

  main.appendChild(
    el('section', { class: 'contenedor' },
      el('h1', {}, 'Nueva solicitud'),
      el('p', { class: 'campo-ayuda' }, 'Solo se registran datos del trabajo. No se piden datos de contacto ni de pago del cliente.'),
      form,
    ),
  );

  api.get('/catalogos').then((catalogos) => {
    for (const tipo of catalogos.tipos) campoTipo.appendChild(el('option', { value: tipo.id_tipo }, tipo.nombre));
  }).catch(() => {
    vaciar(contenedorAviso);
    contenedorAviso.appendChild(aviso('error', 'No pudimos cargar los tipos de trabajo. Recarga la página.'));
  });

  form.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    vaciar(contenedorAviso);
    limpiarErroresCampo();
    let valido = true;
    if (!campoTipo.value) { marcarErrorCampo(campoTipo, errorTipo, 'Elige un tipo de trabajo.'); valido = false; }
    const descripcion = campoDescripcion.value.trim();
    if (!descripcion) { marcarErrorCampo(campoDescripcion, errorDescripcion, 'Escribe una descripción.'); valido = false; }
    else if (descripcion.length < 5) { marcarErrorCampo(campoDescripcion, errorDescripcion, 'Escribe al menos 5 caracteres.'); valido = false; }
    // HM-01 (Informe 3 / pruebas manuales, 21-11-2026): mismo control que el servidor.
    else if (/[<>]/.test(descripcion)) { marcarErrorCampo(campoDescripcion, errorDescripcion, 'No se permiten los caracteres "<" ni ">".'); valido = false; }
    if (!campoFecha.value) { marcarErrorCampo(campoFecha, errorFecha, 'Elige una fecha comprometida.'); valido = false; }
    else if (campoFecha.value < hoy) { marcarErrorCampo(campoFecha, errorFecha, 'Elige una fecha desde hoy en adelante.'); valido = false; }
    if (!valido) return;

    botonGuardar.disabled = true;
    botonGuardar.textContent = 'Guardando…';
    try {
      const resultado = await api.post('/trabajos', {
        idTipo: Number(campoTipo.value),
        descripcion: campoDescripcion.value.trim(),
        cantidad: Number(campoCantidad.value),
        fechaCompromiso: campoFecha.value,
      });
      irA(`#/trabajos/${resultado.codigo}`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 400) mostrar('error', describirErrorApi(err, CAMPOS_NUEVA_SOLICITUD, 'Revisa los datos ingresados.'));
      else mostrar('error', 'No pudimos registrar la solicitud. Revisa tu conexión e inténtalo otra vez.');
      botonGuardar.disabled = false;
      botonGuardar.textContent = 'Registrar solicitud';
    }
  });

  function mostrar(tipo, mensaje) {
    vaciar(contenedorAviso);
    contenedorAviso.appendChild(aviso(tipo, mensaje));
  }
}
