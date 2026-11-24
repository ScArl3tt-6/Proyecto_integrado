// Cliente único de la API: agrega el CSRF, reintenta una vez con renovación ante un 401
// y nunca guarda tokens fuera de las cookies HttpOnly que gestiona el servidor.

// Rutas donde un 401 es una respuesta de negocio (credenciales o contraseña actual incorrectas),
// no una sesión expirada: en estas nunca se intenta renovar.
// HM-03 (Informe 3 / pruebas manuales, 21-11-2026): "/auth/mfa/desactivar" devuelve 401 con la
// contraseña actual incorrecta (igual que "/auth/cambiar-contrasena", ya en esta lista) pero no
// estaba aquí; el 401 se trataba como sesión expirada y cerraba la sesión en vez de mostrar el
// error junto al campo (que la pantalla ya sabía hacer, ver web/js/pantallas/cuenta.js).
const RUTAS_SIN_RENOVACION = new Set(['/auth/login', '/auth/login/verificar', '/auth/renovar', '/auth/cambiar-contrasena', '/auth/restablecer', '/auth/mfa/desactivar']);

export class ApiError extends Error {
  constructor(status, cuerpo, retryAfter) {
    super(cuerpo?.error || 'Error de la API');
    this.status = status;
    this.cuerpo = cuerpo;
    this.retryAfter = retryAfter;
  }
}

function leerCookie(nombre) {
  const coincidencia = document.cookie.match(`(?:^|; )${nombre}=([^;]*)`);
  return coincidencia ? decodeURIComponent(coincidencia[1]) : null;
}

// Punto A de la revisión del equipo (19-11-2026): si el servidor que responde cambió de versión a
// mitad de sesión (por ejemplo, alguien lo reinició con código nuevo, o quedó uno viejo corriendo),
// se avisa una sola vez con un evento; no interrumpe la acción en curso ni reintenta nada.
let versionConocida = null;
let avisoYaEmitido = false;
function notarVersion(respuesta) {
  const version = respuesta.headers.get('x-sst-version');
  if (!version) return;
  if (versionConocida === null) { versionConocida = version; return; }
  if (version !== versionConocida && !avisoYaEmitido) {
    avisoYaEmitido = true;
    window.dispatchEvent(new CustomEvent('sst:version-nueva'));
  }
}

async function intentarRenovar() {
  try {
    const csrf = leerCookie('sst_csrf');
    const respuesta = await fetch('/api/auth/renovar', {
      method: 'POST',
      credentials: 'same-origin',
      headers: csrf ? { 'X-CSRF-Token': csrf } : {},
    });
    return respuesta.status === 204;
  } catch {
    return false;
  }
}

async function solicitud(metodo, ruta, cuerpo, { reintentando = false } = {}) {
  const opciones = {
    method: metodo,
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
  };
  if (metodo !== 'GET') {
    const csrf = leerCookie('sst_csrf');
    if (csrf) opciones.headers['X-CSRF-Token'] = csrf;
  }
  if (cuerpo !== undefined) opciones.body = JSON.stringify(cuerpo);

  let respuesta;
  try {
    respuesta = await fetch(`/api${ruta}`, opciones);
  } catch {
    throw new ApiError(0, { error: 'Sin conexión' });
  }

  notarVersion(respuesta);

  if (respuesta.status === 204) return null;

  const tipo = respuesta.headers.get('content-type') || '';
  const datos = tipo.includes('application/json') ? await respuesta.json().catch(() => null) : null;

  if (respuesta.ok) return datos;

  if (respuesta.status === 401 && !RUTAS_SIN_RENOVACION.has(ruta)) {
    // Un 401 por inactividad ya cerró la sesión en el servidor: no tiene sentido intentar renovarla
    // (eso solo renovaría el token de acceso, no la actividad real), así que se avisa directamente.
    if (datos?.motivo === 'INACTIVIDAD') {
      window.dispatchEvent(new CustomEvent('sst:sesion-expirada', { detail: { motivo: 'INACTIVIDAD' } }));
    } else {
      if (!reintentando) {
        const renovada = await intentarRenovar();
        if (renovada) return solicitud(metodo, ruta, cuerpo, { reintentando: true });
      }
      window.dispatchEvent(new CustomEvent('sst:sesion-expirada'));
    }
  }

  const retryAfter = Number(respuesta.headers.get('retry-after')) || undefined;
  throw new ApiError(respuesta.status, datos, retryAfter);
}

export const api = {
  get: (ruta) => solicitud('GET', ruta),
  post: (ruta, cuerpo) => solicitud('POST', ruta, cuerpo),
  patch: (ruta, cuerpo) => solicitud('PATCH', ruta, cuerpo),
};
