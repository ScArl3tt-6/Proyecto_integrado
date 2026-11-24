import { api, ApiError } from '../api.js';
import { el, vaciar, aviso, etiquetaCampo, describirErrorApi } from '../ui.js';
import { tarjetaTrabajo, estadoVacio, estadoCarga, estadoError, paginador, TEXTO_ESTADO, selectorOrden, barraFiltros, AYUDA_ORDEN } from '../componentes.js';

const CAMPOS_NUEVA_SOLICITUD = { idTipo: 'Tipo de trabajo', descripcion: 'Descripción', cantidad: 'Cantidad', fechaCompromiso: 'Fecha comprometida' };

export function renderMisSolicitudes(main, sesion, irA) {
  const filtroEstado = el('select', { id: 'filtro-estado' }, el('option', { value: '' }, 'Todos los estados'),
    ...Object.entries(TEXTO_ESTADO).map(([valor, texto]) => el('option', { value: valor }, texto)));
  let orden = 'entrega_proxima';

  const contenedor = el('section', { class: 'contenedor' },
    el('div', { class: 'encabezado-pantalla' },
      el('h1', {}, 'Mis solicitudes'),
      el('a', { class: 'boton boton-primario', href: '#/nueva-solicitud' }, 'Nueva solicitud'),
    ),
    barraFiltros(
      el('div', { class: 'campo' }, el('label', { for: 'filtro-estado' }, 'Filtrar por estado'), filtroEstado),
      selectorOrden({ id: 'orden-mis-solicitudes', valor: orden, alCambiar: (v) => { orden = v; pagina = 1; cargar(); } }),
    ),
    el('p', { class: 'campo-ayuda' }, AYUDA_ORDEN),
  );
  const listaNodo = el('div', { class: 'lista-trabajos' });
  const piePagina = el('div');
  contenedor.appendChild(listaNodo);
  contenedor.appendChild(piePagina);
  main.appendChild(contenedor);

  let pagina = 1;
  filtroEstado.addEventListener('change', () => { pagina = 1; cargar(); });
  cargar();

  async function cargar() {
    vaciar(listaNodo);
    vaciar(piePagina);
    listaNodo.appendChild(estadoCarga());
    try {
      const filtro = filtroEstado.value ? `&estado=${filtroEstado.value}` : '';
      // Punto 9 de la revisión del equipo (19-11-2026): "Mis solicitudes" ya no se ve plana, pide
      // la línea de tiempo de etapas junto con el resto del listado.
      const trabajos = await api.get(`/trabajos?pagina=${pagina}&limite=20&conEtapas=true&orden=${orden}${filtro}`);
      vaciar(listaNodo);
      if (!trabajos.length) {
        listaNodo.appendChild(estadoVacio(pagina === 1 ? 'Todavía no registras solicitudes.' : 'No hay más solicitudes.'));
      } else {
        for (const trabajo of trabajos) {
          const verDetalle = el('a', { class: 'boton boton-secundario', href: `#/trabajos/${trabajo.codigo}` }, 'Ver detalle');
          listaNodo.appendChild(tarjetaTrabajo(trabajo, { accion: verDetalle }));
        }
      }
      piePagina.appendChild(paginador({ pagina, llena: trabajos.length === 20, alCambiar: (p) => { pagina = p; cargar(); } }));
    } catch {
      vaciar(listaNodo);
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
