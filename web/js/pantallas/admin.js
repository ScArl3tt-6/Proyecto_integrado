import { api, ApiError } from '../api.js';
import { el, vaciar, aviso, abrirDialogoConfirmacion, etiquetaCampo, describirErrorApi, conEspera, menuAcciones } from '../ui.js';
import { estadoVacio, estadoCarga, estadoError, formatoFechaHora, filaEvento, barraFiltros, paginador, TEXTO_EVENTO } from '../componentes.js';
import { ROL_TEXTO, AREAS_POR_ROL } from '../permisos.js';

const TODAS_LAS_AREAS = [...new Set(Object.values(AREAS_POR_ROL).flat())].sort();

const CAMPOS_CREAR_CUENTA = { nombre: 'Nombre', correo: 'Correo', rol: 'Rol', area: 'Área' };

const ROLES = ['ADMINISTRADOR', 'PRODUCCION', 'DISENO', 'VENDEDOR', 'OPERARIO'];

function selectRoles(valorActual, id) {
  return el('select', { id }, ...ROLES.map((r) => el('option', { value: r, selected: r === valorActual || undefined }, ROL_TEXTO[r])));
}

// El área se recalcula según el rol elegido: solo se puede asignar un área que tenga sentido
// para ese rol (evita, por ejemplo, un rol de Diseño con área Administración).
function selectAreas(rolActual, valorActual, id) {
  const campo = el('select', { id });
  pintarOpcionesArea(campo, rolActual, valorActual);
  return campo;
}

function pintarOpcionesArea(campo, rol, valorActual) {
  vaciar(campo);
  const areasValidas = AREAS_POR_ROL[rol] || [];
  campo.appendChild(el('option', { value: '' }, 'Sin área'));
  for (const area of areasValidas) campo.appendChild(el('option', { value: area, selected: area === valorActual || undefined }, area));
  campo.disabled = areasValidas.length === 0;
}

export function renderUsuarios(main, sesion, irA) {
  const contenedorAvisoAlta = el('div');
  const campoNombre = el('input', { id: 'nombre-nuevo', type: 'text', required: true, minlength: 3, maxlength: 80, placeholder: 'Ej.: María Soto', 'aria-describedby': 'nombre-nuevo-error' });
  const errorNombre = el('p', { class: 'campo-error', id: 'nombre-nuevo-error', role: 'alert' });
  errorNombre.hidden = true;
  const campoCorreo = el('input', { id: 'correo-nuevo', type: 'email', required: true, maxlength: 120, placeholder: 'Ej.: maria@kotoduo.test', 'aria-describedby': 'correo-nuevo-error' });
  const errorCorreo = el('p', { class: 'campo-error', id: 'correo-nuevo-error', role: 'alert' });
  errorCorreo.hidden = true;
  const campoRol = selectRoles('VENDEDOR', 'rol-nuevo');
  const campoArea = selectAreas('VENDEDOR', '', 'area-nuevo');
  campoRol.addEventListener('change', () => pintarOpcionesArea(campoArea, campoRol.value, null));
  const botonCrear = el('button', { type: 'submit', class: 'boton boton-primario' }, 'Crear cuenta');

  const formAlta = el('form', { novalidate: true },
    contenedorAvisoAlta,
    el('div', { class: 'campo' }, etiquetaCampo('Nombre', { for: 'nombre-nuevo' }), campoNombre, errorNombre),
    el('div', { class: 'campo' }, etiquetaCampo('Correo', { for: 'correo-nuevo' }), campoCorreo, errorCorreo),
    el('div', { class: 'campo' }, etiquetaCampo('Rol', { for: 'rol-nuevo' }), campoRol),
    el('div', { class: 'campo' }, etiquetaCampo('Área', { for: 'area-nuevo', opcional: true }), campoArea),
    // Punto 7 de la revisión del equipo (19-11-2026): Administración ya no fija ni conoce ninguna
    // contraseña; tras crear la cuenta se le entrega un enlace de primer acceso (igual que un
    // restablecimiento) para que la persona cree la suya.
    el('p', { class: 'campo-ayuda' }, 'Al crear la cuenta se genera un enlace de primer acceso para que esa persona cree su propia contraseña.'),
    botonCrear,
  );

  // Fase A de la revisión de UX por perfil (Prompt 4, 05-12-2026): buscador por nombre/correo y
  // filtro por rol, área y estado, para acotar la lista a medida que crece el personal.
  const campoBusqueda = el('input', { id: 'busqueda-usuarios', type: 'search', placeholder: 'Ej.: María Soto o maria@kotoduo.test' });
  const filtroRol = el('select', { id: 'filtro-rol-usuarios' }, el('option', { value: '' }, 'Todos los roles'),
    ...ROLES.map((r) => el('option', { value: r }, ROL_TEXTO[r])));
  const filtroArea = el('select', { id: 'filtro-area-usuarios' }, el('option', { value: '' }, 'Todas las áreas'),
    ...TODAS_LAS_AREAS.map((a) => el('option', { value: a }, a)));
  const filtroEstado = el('select', { id: 'filtro-estado-usuarios' },
    el('option', { value: '' }, 'Todos los estados'), el('option', { value: 'true' }, 'Activas'), el('option', { value: 'false' }, 'Inactivas'));

  const listaNodo = el('div', { class: 'lista-trabajos' });

  main.appendChild(
    el('section', { class: 'contenedor' },
      el('h1', {}, 'Usuarios'),
      el('h2', {}, 'Crear cuenta'),
      el('div', { class: 'tarjeta' }, formAlta),
      el('h2', {}, 'Cuentas'),
      barraFiltros(
        el('div', { class: 'campo' }, etiquetaCampo('Buscar por nombre o correo', { for: 'busqueda-usuarios', opcional: true }), campoBusqueda),
        el('div', { class: 'campo' }, el('label', { for: 'filtro-rol-usuarios' }, 'Rol'), filtroRol),
        el('div', { class: 'campo' }, el('label', { for: 'filtro-area-usuarios' }, 'Área'), filtroArea),
        el('div', { class: 'campo' }, el('label', { for: 'filtro-estado-usuarios' }, 'Estado'), filtroEstado),
      ),
      listaNodo,
    ),
  );

  campoBusqueda.addEventListener('input', conEspera(cargar));
  filtroRol.addEventListener('change', cargar);
  filtroArea.addEventListener('change', cargar);
  filtroEstado.addEventListener('change', cargar);
  cargar();

  function limpiarErroresAlta() {
    for (const [input, error] of [[campoNombre, errorNombre], [campoCorreo, errorCorreo]]) {
      input.removeAttribute('aria-invalid');
      error.hidden = true;
    }
  }
  function marcarErrorAlta(input, error, mensaje) {
    input.setAttribute('aria-invalid', 'true');
    error.textContent = mensaje;
    error.hidden = false;
  }

  formAlta.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    vaciar(contenedorAvisoAlta);
    limpiarErroresAlta();
    let valido = true;
    const nombre = campoNombre.value.trim();
    if (!nombre) { marcarErrorAlta(campoNombre, errorNombre, 'Escribe el nombre.'); valido = false; }
    else if (nombre.length < 3) { marcarErrorAlta(campoNombre, errorNombre, 'Escribe al menos 3 caracteres.'); valido = false; }
    // HM-01 (Informe 3 / pruebas manuales, 21-11-2026): mismo control que el servidor.
    else if (/[<>]/.test(nombre)) { marcarErrorAlta(campoNombre, errorNombre, 'No se permiten los caracteres "<" ni ">".'); valido = false; }
    if (!campoCorreo.value.trim()) { marcarErrorAlta(campoCorreo, errorCorreo, 'Escribe un correo.'); valido = false; }
    if (!valido) return;

    botonCrear.disabled = true;
    botonCrear.textContent = 'Creando…';
    try {
      const nombreCreado = nombre;
      const resultado = await api.post('/usuarios', {
        nombre, correo: campoCorreo.value.trim(), rol: campoRol.value, area: campoArea.value || undefined,
      });
      formAlta.reset();
      pintarOpcionesArea(campoArea, campoRol.value, null);
      mostrarAlta('exito', 'Cuenta creada. Copia el enlace de primer acceso que se abre a continuación y entrégaselo a la persona.');
      cargar();
      abrirDialogoEnlace(`Enlace de primer acceso para ${nombreCreado}`, nombreCreado, Promise.resolve(resultado));
    } catch (err) {
      mostrarAlta('error', err instanceof ApiError ? describirErrorApi(err, CAMPOS_CREAR_CUENTA, 'No pudimos crear la cuenta.') : 'No pudimos crear la cuenta. Revisa tu conexión.');
    } finally {
      botonCrear.disabled = false;
      botonCrear.textContent = 'Crear cuenta';
    }
  });

  function mostrarAlta(tipo, mensaje) {
    vaciar(contenedorAvisoAlta);
    contenedorAvisoAlta.appendChild(aviso(tipo, mensaje));
  }

  async function cargar() {
    vaciar(listaNodo);
    listaNodo.appendChild(estadoCarga());
    try {
      const parametros = new URLSearchParams();
      if (campoBusqueda.value.trim()) parametros.set('busqueda', campoBusqueda.value.trim());
      if (filtroRol.value) parametros.set('rol', filtroRol.value);
      if (filtroArea.value) parametros.set('area', filtroArea.value);
      if (filtroEstado.value) parametros.set('activo', filtroEstado.value);
      const usuarios = await api.get(`/usuarios${parametros.toString() ? `?${parametros}` : ''}`);
      vaciar(listaNodo);
      if (!usuarios.length) {
        listaNodo.appendChild(estadoVacio(parametros.toString() ? 'No hay cuentas que coincidan con lo buscado.' : 'No hay cuentas registradas.'));
        return;
      }
      listaNodo.appendChild(el('table', { class: 'tabla-simple' },
        el('thead', {}, el('tr', {}, el('th', {}, 'Nombre'), el('th', {}, 'Correo'), el('th', {}, 'Rol'), el('th', {}, 'Área'), el('th', {}, 'Estado'), el('th', {}, 'Último acceso'), el('th', {}, 'Acciones'))),
        el('tbody', {}, ...usuarios.map((u) => fila(u))),
      ));
    } catch {
      vaciar(listaNodo);
      listaNodo.appendChild(estadoError('No pudimos cargar las cuentas. Revisa tu conexión e inténtalo otra vez.', cargar));
    }
  }

  // Punto 10 de la revisión del equipo (19-11-2026): una acción principal visible ("Cambiar rol o
  // área", la más habitual), el resto en un menú (menuAcciones, nativo con <details>/<summary>),
  // en vez de 2 a 4 botones del mismo peso visual, uno de ellos destructivo.
  function fila(usuario) {
    const esUnoMismo = usuario.id_usuario === sesion.id;
    const botonPerfil = el('button', { type: 'button', class: 'boton boton-secundario' }, 'Cambiar rol o área');
    botonPerfil.addEventListener('click', () => abrirDialogoPerfil(usuario, cargar));

    const celdaEstado = el('td', { 'data-label': 'Estado' },
      el('span', { class: `chip ${usuario.activo ? 'chip-ok' : 'chip-error'}` }, usuario.activo ? 'Activa' : 'Inactiva'),
      usuario.bloqueado ? el('span', { class: 'chip chip-error' }, 'Bloqueada') : null,
      usuario.mfa_habilitado ? el('span', { class: 'chip chip-ok' }, '2FA') : null,
    );

    const accionesMenu = [];
    if (usuario.activo) {
      accionesMenu.push({ texto: 'Generar enlace', onClick: () => abrirDialogoRestablecimiento(usuario) });
    }
    if (usuario.mfa_habilitado) {
      accionesMenu.push({
        texto: 'Desactivar 2FA',
        onClick: async () => {
          const confirmado = await abrirDialogoConfirmacion({
            titulo: 'Desactivar verificación en dos pasos',
            mensaje: `¿Desactivar la verificación en dos pasos de ${usuario.nombre}? Útil si perdió el acceso a su aplicación de autenticación.`,
            textoConfirmar: 'Desactivar',
            peligro: true,
          });
          if (!confirmado) return;
          try {
            await api.post(`/usuarios/${usuario.id_usuario}/mfa/desactivar`, {});
            cargar();
          } catch {
            listaNodo.prepend(aviso('error', 'No pudimos desactivar la verificación en dos pasos.'));
          }
        },
      });
    }
    if (!esUnoMismo) {
      accionesMenu.push({
        texto: usuario.activo ? 'Desactivar cuenta' : 'Activar cuenta',
        peligro: usuario.activo,
        onClick: async () => {
          const confirmado = await abrirDialogoConfirmacion({
            titulo: usuario.activo ? 'Desactivar cuenta' : 'Activar cuenta',
            mensaje: `¿${usuario.activo ? 'Desactivar' : 'Activar'} la cuenta de ${usuario.nombre}?`,
            textoConfirmar: usuario.activo ? 'Desactivar' : 'Activar',
            peligro: usuario.activo,
          });
          if (!confirmado) return;
          try {
            await api.patch(`/usuarios/${usuario.id_usuario}/estado`, { activo: !usuario.activo });
            cargar();
          } catch {
            listaNodo.prepend(aviso('error', 'No pudimos actualizar el estado de la cuenta.'));
          }
        },
      });
    }

    const acciones = el('td', { class: 'celda-acciones' }, botonPerfil);
    if (accionesMenu.length) acciones.appendChild(menuAcciones(`Más acciones para ${usuario.nombre}`, accionesMenu));

    return el('tr', {},
      el('td', { 'data-label': 'Nombre' }, usuario.nombre),
      el('td', { 'data-label': 'Correo' }, usuario.correo),
      el('td', { 'data-label': 'Rol' }, ROL_TEXTO[usuario.rol] || usuario.rol),
      el('td', { 'data-label': 'Área' }, usuario.area || '—'),
      celdaEstado,
      el('td', { 'data-label': 'Último acceso' }, formatoFechaHora(usuario.ultimoAcceso, 'Nunca')),
      acciones,
    );
  }

  function abrirDialogoPerfil(usuario, alGuardar) {
    const campoRolDialogo = selectRoles(usuario.rol, 'rol-dialogo-perfil');
    const campoAreaDialogo = selectAreas(usuario.rol, usuario.area || '', 'area-dialogo-perfil');
    campoRolDialogo.addEventListener('change', () => pintarOpcionesArea(campoAreaDialogo, campoRolDialogo.value, null));
    const error = el('p', { class: 'campo-error' });
    error.hidden = true;

    const dialogo = el('dialog', { class: 'dialogo' },
      el('h2', {}, `Rol y área de ${usuario.nombre}`),
      el('div', { class: 'campo' }, el('label', { for: 'rol-dialogo-perfil' }, 'Rol'), campoRolDialogo),
      el('div', { class: 'campo' }, el('label', { for: 'area-dialogo-perfil' }, 'Área'), campoAreaDialogo),
      error,
      el('div', { class: 'dialogo-acciones' }),
    );
    const acciones = dialogo.querySelector('.dialogo-acciones');
    const cancelar = el('button', { type: 'button', class: 'boton boton-secundario' }, 'Cancelar');
    cancelar.addEventListener('click', () => dialogo.close());
    const guardar = el('button', { type: 'button', class: 'boton boton-primario' }, 'Guardar');
    guardar.addEventListener('click', async () => {
      try {
        await api.patch(`/usuarios/${usuario.id_usuario}/perfil`, { rol: campoRolDialogo.value, area: campoAreaDialogo.value || undefined });
        dialogo.close();
        alGuardar();
      } catch (err) {
        error.hidden = false;
        error.textContent = err instanceof ApiError && err.status === 409 ? 'No puedes modificar tu propio perfil.' : 'No pudimos guardar los cambios.';
      }
    });
    acciones.appendChild(cancelar);
    acciones.appendChild(guardar);
    dialogo.addEventListener('close', () => dialogo.remove());
    document.body.appendChild(dialogo);
    dialogo.showModal();
  }

  function abrirDialogoRestablecimiento(usuario) {
    abrirDialogoEnlace(
      `Enlace para restablecer la contraseña de ${usuario.nombre}`,
      usuario.nombre,
      api.post(`/usuarios/${usuario.id_usuario}/restablecimiento`, {}),
    );
  }
}

// Diálogo con un enlace de un solo uso para que alguien cree su contraseña sin que Administración
// la conozca (primer acceso, al crear la cuenta, o restablecimiento desde "Usuarios"): mismo
// mecanismo, misma pantalla (punto 7 de la revisión del equipo, 19-11-2026). "promesaDatos" resuelve
// { enlace, minutos }, ya armado por el servidor con su URL base configurable (no con la URL que
// Administración tenga abierta en el navegador en ese momento).
function abrirDialogoEnlace(titulo, nombrePersona, promesaDatos) {
  const cuerpo = el('div', {}, estadoCarga());
  const cerrar = el('button', { type: 'button', class: 'boton boton-secundario' }, 'Cerrar');
  cerrar.addEventListener('click', () => dialogo.close());
  const dialogo = el('dialog', { class: 'dialogo' },
    el('h2', {}, titulo),
    cuerpo,
    el('div', { class: 'dialogo-acciones' }, cerrar),
  );
  dialogo.addEventListener('close', () => dialogo.remove());
  document.body.appendChild(dialogo);
  dialogo.showModal();

  promesaDatos.then(({ enlace, minutos }) => {
    const campoEnlace = el('input', { type: 'text', value: enlace, readonly: true, 'aria-label': 'Enlace' });
    const botonCopiar = el('button', { type: 'button', class: 'boton boton-secundario' }, 'Copiar enlace');
    botonCopiar.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(enlace);
        botonCopiar.textContent = 'Copiado';
        setTimeout(() => { botonCopiar.textContent = 'Copiar enlace'; }, 2000);
      } catch {
        campoEnlace.select();
      }
    });
    vaciar(cuerpo);
    cuerpo.appendChild(el('div', { class: 'campo' }, campoEnlace, botonCopiar));
    cuerpo.appendChild(el('p', { class: 'campo-ayuda' },
      `Vence en ${minutos} minutos y sirve una sola vez. Entrégaselo a ${nombrePersona} de forma segura (en persona o por un canal que ya uses con ella).`));
    campoEnlace.focus();
    campoEnlace.select();
  }).catch(() => {
    vaciar(cuerpo);
    cuerpo.appendChild(aviso('error', 'No pudimos generar el enlace. Inténtalo otra vez.'));
  });
}

// Punto 1 de la revisión del equipo (18-11-2026): códigos internos traducidos, quién lo hizo (con
// nombre, no solo rol), detalle útil, elegir el trabajo de una lista con búsqueda (en vez de
// escribir el código), y los últimos eventos visibles por defecto sin tener que buscar primero.
export function renderBitacora(main, sesion, irA) {
  const LIMITE = 30;
  const contenedorAviso = el('div');
  const campoBusqueda = el('input', {
    id: 'busqueda-bitacora', type: 'text', list: 'trabajos-bitacora', placeholder: 'Ej.: KT-2026-0005 o "poleras"', autocomplete: 'off',
  });
  const listaTrabajos = el('datalist', { id: 'trabajos-bitacora' });
  const botonQuitarFiltro = el('button', { type: 'button', class: 'boton boton-secundario' }, 'Ver los últimos eventos de todos');
  botonQuitarFiltro.hidden = true;

  // Fase A de la revisión de UX por perfil (Prompt 4, 05-12-2026): además del filtro por trabajo
  // (de arriba), acotar los últimos eventos de todos los trabajos por tipo de evento, por quién lo
  // hizo y por rango de fechas. Solo tienen efecto en esa vista (no en la de un trabajo puntual, que
  // ya trae su propio historial completo), así que se ocultan mientras haya un trabajo filtrado.
  const filtroTipo = el('select', { id: 'filtro-tipo-bitacora' }, el('option', { value: '' }, 'Todos los tipos'),
    ...Object.entries(TEXTO_EVENTO).map(([valor, texto]) => el('option', { value: valor }, texto)));
  const filtroPersona = el('select', { id: 'filtro-persona-bitacora' }, el('option', { value: '' }, 'Cualquier persona'));
  const campoFechaDesde = el('input', { id: 'fecha-desde-bitacora', type: 'date' });
  const campoFechaHasta = el('input', { id: 'fecha-hasta-bitacora', type: 'date' });
  const filaFiltrosExtra = barraFiltros(
    el('div', { class: 'campo' }, el('label', { for: 'filtro-tipo-bitacora' }, 'Tipo de evento'), filtroTipo),
    el('div', { class: 'campo' }, el('label', { for: 'filtro-persona-bitacora' }, 'Persona'), filtroPersona),
    el('div', { class: 'campo' }, etiquetaCampo('Desde', { for: 'fecha-desde-bitacora', opcional: true }), campoFechaDesde),
    el('div', { class: 'campo' }, etiquetaCampo('Hasta', { for: 'fecha-hasta-bitacora', opcional: true }), campoFechaHasta),
  );
  const errorFechas = el('p', { class: 'campo-error', role: 'alert' });
  errorFechas.hidden = true;
  const resultado = el('div');
  const piePagina = el('div');

  main.appendChild(el('section', { class: 'contenedor' },
    el('h1', {}, 'Bitácora'),
    contenedorAviso,
    el('div', { class: 'campo' },
      etiquetaCampo('Filtrar por trabajo', { for: 'busqueda-bitacora', opcional: true }),
      campoBusqueda, listaTrabajos,
    ),
    botonQuitarFiltro,
    filaFiltrosExtra,
    errorFechas,
    resultado,
    piePagina,
  ));

  let pagina = 1;
  poblarPersonas();
  filtroTipo.addEventListener('change', () => { pagina = 1; cargarRecientes(); });
  filtroPersona.addEventListener('change', () => { pagina = 1; cargarRecientes(); });
  campoFechaDesde.addEventListener('change', () => { pagina = 1; cargarRecientes(); });
  campoFechaHasta.addEventListener('change', () => { pagina = 1; cargarRecientes(); });

  async function poblarPersonas() {
    try {
      const usuarios = await api.get('/usuarios');
      for (const u of usuarios.slice().sort((a, b) => a.nombre.localeCompare(b.nombre))) {
        filtroPersona.appendChild(el('option', { value: String(u.id_usuario) }, u.nombre));
      }
    } catch { /* el filtro por persona es una ayuda opcional; si falla, el resto de la bitácora sigue funcionando */ }
  }

  const buscarTrabajos = conEspera(async (texto) => {
    if (!texto.trim()) { vaciar(listaTrabajos); return; }
    try {
      const trabajos = await api.get(`/trabajos?busqueda=${encodeURIComponent(texto.trim())}&limite=8`);
      vaciar(listaTrabajos);
      for (const t of trabajos) listaTrabajos.appendChild(el('option', { value: t.codigo }, t.descripcion));
    } catch { /* la búsqueda es una ayuda opcional; si falla, se puede seguir escribiendo el código a mano */ }
  });
  campoBusqueda.addEventListener('input', () => {
    const valor = campoBusqueda.value.trim().toUpperCase();
    // Un código completo (escrito a mano, pegado, o elegido de la lista: las tres formas disparan
    // este mismo evento) carga directo esa bitácora, sin depender de que la búsqueda de sugerencias
    // ya haya llegado — si el código no existe, cargarTrabajo ya avisa con claridad.
    if (/^KT-\d{4}-\d{4}$/.test(valor)) { cargarTrabajo(valor); return; }
    buscarTrabajos(campoBusqueda.value);
  });
  botonQuitarFiltro.addEventListener('click', () => {
    campoBusqueda.value = '';
    botonQuitarFiltro.hidden = true;
    filaFiltrosExtra.hidden = false;
    pagina = 1;
    cargarRecientes();
  });

  async function cargarRecientes() {
    vaciar(resultado);
    vaciar(contenedorAviso);
    vaciar(piePagina);
    errorFechas.hidden = true;
    resultado.appendChild(estadoCarga());
    try {
      const parametros = new URLSearchParams({ pagina: String(pagina), limite: String(LIMITE) });
      if (filtroTipo.value) parametros.set('tipo', filtroTipo.value);
      if (filtroPersona.value) parametros.set('idUsuario', filtroPersona.value);
      if (campoFechaDesde.value) parametros.set('fechaDesde', campoFechaDesde.value);
      if (campoFechaHasta.value) parametros.set('fechaHasta', campoFechaHasta.value);
      const { total, items } = await api.get(`/auditoria/recientes?${parametros}`);
      vaciar(resultado);
      const hayFiltros = parametros.has('tipo') || parametros.has('idUsuario') || parametros.has('fechaDesde') || parametros.has('fechaHasta');
      if (!items.length) {
        resultado.appendChild(estadoVacio(hayFiltros ? 'No hay eventos que coincidan con lo buscado.' : 'Todavía no hay eventos registrados.'));
        return;
      }
      resultado.appendChild(el('p', { class: 'campo-ayuda' }, 'Últimos eventos de todos los trabajos. Escribe arriba para filtrar por uno en particular.'));
      resultado.appendChild(el('ol', { class: 'lista-bitacora' }, ...items.map((e) => filaEvento(e, { mostrarCodigo: true }))));
      piePagina.appendChild(paginador({ pagina, llena: pagina * LIMITE < total, alCambiar: (p) => { pagina = p; cargarRecientes(); } }));
    } catch (err) {
      vaciar(resultado);
      if (err instanceof ApiError && err.status === 400) {
        errorFechas.textContent = 'La fecha "hasta" debe ser igual o posterior a la fecha "desde".';
        errorFechas.hidden = false;
      }
      resultado.appendChild(estadoError('No pudimos cargar la bitácora. Revisa tu conexión e inténtalo otra vez.', cargarRecientes));
    }
  }

  async function cargarTrabajo(codigo) {
    vaciar(resultado);
    vaciar(contenedorAviso);
    vaciar(piePagina);
    botonQuitarFiltro.hidden = false;
    filaFiltrosExtra.hidden = true;
    resultado.appendChild(estadoCarga());
    try {
      const eventos = await api.get(`/auditoria/trabajos/${codigo}`);
      vaciar(resultado);
      if (!eventos.length) { resultado.appendChild(estadoVacio('No hay eventos para ese trabajo.')); return; }
      resultado.appendChild(el('p', { class: 'campo-ayuda' }, `Mostrando ${codigo}.`));
      resultado.appendChild(el('ol', { class: 'lista-bitacora' }, ...eventos.map((e) => filaEvento(e))));
    } catch (err) {
      vaciar(resultado);
      const mensaje = err instanceof ApiError && err.status === 404 ? 'No encontramos ese código de trabajo.' : 'No pudimos cargar la bitácora. Revisa tu conexión e inténtalo otra vez.';
      resultado.appendChild(estadoError(mensaje, () => cargarTrabajo(codigo)));
    }
  }

  cargarRecientes();
}
