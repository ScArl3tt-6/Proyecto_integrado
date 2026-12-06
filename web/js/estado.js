// Estado de sesión en memoria (solo para esta pestaña y mientras dura la página): nunca en
// localStorage, sessionStorage ni en el DOM. Los tokens los maneja el servidor con cookies HttpOnly.
import { api } from './api.js';

let sesionActual = null;
let banderaSesionExpirada = false;
let motivoSesionExpirada = null;

export function obtenerSesion() {
  return sesionActual;
}

export function guardarSesion(datos) {
  sesionActual = datos;
}

export function limpiarSesion() {
  sesionActual = null;
}

export function marcarSesionExpirada(motivo) {
  banderaSesionExpirada = true;
  motivoSesionExpirada = motivo || null;
}

// Se consume una sola vez, para que el aviso solo aparezca en la primera pantalla de ingreso tras
// expirar. Devuelve null si no hay nada que avisar, o el motivo (puede ser null) si sí.
export function consumirBanderaSesionExpirada() {
  if (!banderaSesionExpirada) return null;
  const motivo = motivoSesionExpirada;
  banderaSesionExpirada = false;
  motivoSesionExpirada = null;
  return { motivo };
}

// Fase A de la revisión de UX por perfil (Prompt 4, 05-12-2026): tras aprobar una propuesta, el
// detalle del trabajo resalta de inmediato la sección "Materiales" (ya movida cerca del principio
// de la pantalla), en vez de dejar que la persona la encuentre por su cuenta. Una sola vez, igual
// que la bandera de sesión expirada: si se recarga la página o se visita otro trabajo, no vuelve a resaltarse.
let codigoDestacarMateriales = null;

export function marcarDestacarMateriales(codigo) {
  codigoDestacarMateriales = codigo;
}

export function consumirDestacarMateriales(codigo) {
  if (codigoDestacarMateriales !== codigo) return false;
  codigoDestacarMateriales = null;
  return true;
}

export async function cerrarSesion() {
  try {
    await api.post('/auth/logout', {});
  } catch {
    // se limpia el estado local de todas formas
  }
  limpiarSesion();
  location.hash = '#/ingreso';
}

// Cierre por inactividad (solo UX; el servidor sigue expirando la sesión por su cuenta a las 8 horas)
const LIMITE_INACTIVIDAD_MS = 30 * 60 * 1000;
let temporizadorInactividad = null;

export function iniciarVigilanciaInactividad(alExpirar) {
  const reiniciar = () => {
    clearTimeout(temporizadorInactividad);
    temporizadorInactividad = setTimeout(alExpirar, LIMITE_INACTIVIDAD_MS);
  };
  ['click', 'keydown', 'pointerdown', 'scroll'].forEach((evento) => {
    window.addEventListener(evento, reiniciar, { passive: true });
  });
  reiniciar();
}
