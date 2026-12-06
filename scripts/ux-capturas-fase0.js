'use strict';
// Fase 0 del "PROMPT 4": captura de pantallas por perfil contra la URL pública real, para la
// revisión visual de UX. No es una prueba automática (no hay aserciones): solo guarda imágenes en
// evidencias/ux_AAAA-MM-DD/antes/ y un manifiesto (manifiesto.json) con qué es cada una, para
// mirarlas después. Se ejecuta a mano, con el modo demostración encendido.
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const URL_BASE = process.env.SST_URL_VERIFICACION || 'https://vpqia3l9di.execute-api.us-east-1.amazonaws.com';
const FECHA = process.env.SST_FECHA_EVIDENCIA || '2026-12-05';
const CARPETA = process.env.SST_CARPETA_CAPTURAS || path.join(__dirname, '..', 'evidencias', `ux_${FECHA}`, 'antes');

fs.mkdirSync(CARPETA, { recursive: true });

const manifiesto = [];
let n = 0;
async function foto(page, nombre, descripcion) {
  n += 1;
  const archivo = `${String(n).padStart(2, '0')}-${nombre}.png`;
  await page.screenshot({ path: path.join(CARPETA, archivo), fullPage: true });
  manifiesto.push({ archivo, descripcion, ancho: page.viewportSize()?.width });
  console.log(`  ${archivo} — ${descripcion}`);
}

async function esperar(locator, estado = 'visible', timeout = 8000) {
  try { await locator.waitFor({ state: estado, timeout }); return true; } catch { return false; }
}

// Toda pantalla con listas usa el mismo esqueleto de carga (componentes.js, estadoCarga()).
// Esperar a que se vaya (o a que nunca haya aparecido) evita el error de la primera corrida:
// capturar la pantalla antes de que resuelva el api.get() que llena la lista de verdad.
async function esperarCarga(page, timeout = 10000) {
  await esperar(page.locator('.esqueleto').first(), 'detached', timeout);
}

async function sesion(browser, { correo, contrasena, viewport }) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  await page.goto(`${URL_BASE}/`);
  if (correo) {
    await page.getByLabel('Correo').fill(correo);
    await page.getByLabel('Contraseña', { exact: true }).fill(contrasena);
    await page.getByRole('button', { name: 'Ingresar' }).click();
    await page.waitForURL(/#\//, { timeout: 10000 });
  }
  return { context, page };
}

async function principal() {
  const browser = await chromium.launch();
  const ctxLectura = await browser.newContext();
  const cuentas = Object.fromEntries((await (await ctxLectura.request.get(`${URL_BASE}/api/demo/cuentas`)).json()).map((c) => [c.etiqueta, c]));
  await ctxLectura.close();

  // ---------- Ingreso (pública) ----------
  for (const viewport of [{ width: 1280, height: 720 }, { width: 390, height: 844 }]) {
    const { context, page } = await sesion(browser, { viewport });
    await esperar(page.getByRole('heading', { name: 'SST Kotoduo' }));
    await esperar(page.getByRole('group', { name: 'Cuentas de demostración' }));
    await foto(page, `ingreso-demo-${viewport.width}`, `Ingreso con botones de demostración, ${viewport.width}px`);
    await page.getByLabel('Correo').fill(cuentas.Vendedor.correo);
    await page.getByLabel('Contraseña', { exact: true }).fill('clave-incorrecta-ux');
    await page.getByRole('button', { name: 'Ingresar' }).click();
    await esperar(page.getByText('Correo o contraseña incorrectos'));
    await foto(page, `ingreso-error-${viewport.width}`, `Ingreso con credenciales incorrectas, ${viewport.width}px`);
    await context.close();
  }

  // ---------- Vendedor (Jorge) ----------
  for (const viewport of [{ width: 1280, height: 720 }, { width: 390, height: 844 }]) {
    const { context, page } = await sesion(browser, { ...cuentas.Vendedor, viewport });
    await esperar(page.getByRole('heading', { name: 'Mis solicitudes' }));
    await esperarCarga(page);
    await foto(page, `vendedor-mis-solicitudes-${viewport.width}`, `Mis solicitudes con datos, ${viewport.width}px`);
    await page.goto(`${URL_BASE}/#/nueva-solicitud`);
    await esperar(page.getByRole('heading', { name: 'Nueva solicitud' }));
    await esperar(page.locator('#tipo option').nth(1));
    await foto(page, `vendedor-nueva-solicitud-vacia-${viewport.width}`, `Nueva solicitud, formulario vacío, ${viewport.width}px`);
    await page.getByRole('button', { name: 'Registrar solicitud' }).click();
    await esperar(page.getByText('Elige un tipo de trabajo.'));
    await foto(page, `vendedor-nueva-solicitud-error-${viewport.width}`, `Nueva solicitud con errores de validación, ${viewport.width}px`);
    await page.goto(`${URL_BASE}/#/novedades`);
    await esperar(page.getByRole('heading', { name: 'Novedades' }));
    await esperarCarga(page);
    await foto(page, `vendedor-novedades-${viewport.width}`, `Novedades de Vendedor, ${viewport.width}px`);
    await context.close();
  }
  {
    const { context, page } = await sesion(browser, { ...cuentas.Vendedor, viewport: { width: 1280, height: 720 } });
    await page.goto(`${URL_BASE}/#/trabajos/KT-2026-0001`);
    await esperar(page.getByRole('heading', { name: 'KT-2026-0001' }));
    await esperarCarga(page);
    await foto(page, 'vendedor-detalle-solicitado', 'Detalle de un trabajo SOLICITADO (vista de Vendedor)');
    await context.close();
  }

  // ---------- Diseño (Valentina) ----------
  for (const viewport of [{ width: 1280, height: 720 }, { width: 390, height: 844 }]) {
    const { context, page } = await sesion(browser, { ...cuentas['Diseño'], viewport });
    await esperar(page.getByRole('heading', { name: 'Bandeja de diseño' }));
    await esperarCarga(page);
    await foto(page, `diseno-bandeja-${viewport.width}`, `Bandeja de diseño con datos (por tomar / en diseño), ${viewport.width}px`);
    await context.close();
  }
  {
    const { context, page } = await sesion(browser, { ...cuentas['Diseño'], viewport: { width: 1280, height: 720 } });
    await page.goto(`${URL_BASE}/#/trabajos/KT-2026-0003`);
    await esperar(page.getByRole('heading', { name: 'KT-2026-0003' }));
    await esperarCarga(page);
    await foto(page, 'diseno-detalle-rechazado', 'Detalle de un trabajo EN_DISENO con un diseño ya rechazado (motivo visible)');
    await page.goto(`${URL_BASE}/#/disenos/KT-2026-0003/enviar`);
    await esperar(page.getByRole('heading', { level: 1 }));
    await foto(page, 'diseno-enviar-propuesta', 'Formulario "Enviar propuesta"');
    await context.close();
  }

  // ---------- Producción (Marcela) ----------
  for (const viewport of [{ width: 1280, height: 720 }, { width: 390, height: 844 }]) {
    const { context, page } = await sesion(browser, { ...cuentas['Producción'], viewport });
    await esperar(page.getByRole('heading', { name: 'Aprobaciones' }));
    await esperarCarga(page);
    await foto(page, `produccion-aprobaciones-${viewport.width}`, `Aprobaciones pendientes, ${viewport.width}px`);
    await page.goto(`${URL_BASE}/#/panel`);
    await esperar(page.getByRole('heading', { name: 'Panel general' }));
    await esperarCarga(page);
    await foto(page, `produccion-panel-${viewport.width}`, `Panel general, ${viewport.width}px`);
    await context.close();
  }
  {
    const { context, page } = await sesion(browser, { ...cuentas['Producción'], viewport: { width: 1280, height: 720 } });
    await page.goto(`${URL_BASE}/#/disenos/1`);
    await esperar(page.getByRole('heading', { level: 1 }));
    await esperarCarga(page);
    await foto(page, 'produccion-decidir-propuesta', 'Decidir propuesta (diseño PENDIENTE, KT-2026-0002)');
    await page.goto(`${URL_BASE}/#/trabajos/KT-2026-0005`);
    await esperar(page.getByRole('heading', { name: 'KT-2026-0005' }));
    await esperarCarga(page);
    await foto(page, 'produccion-detalle-en-produccion', 'Detalle de un trabajo EN_PRODUCCION (sección Materiales), vista de Producción');
    await page.goto(`${URL_BASE}/#/trabajos/KT-2026-0004`);
    await esperar(page.getByRole('heading', { name: 'KT-2026-0004' }));
    await esperarCarga(page);
    await foto(page, 'produccion-detalle-detenido', 'Detalle de un trabajo DETENIDO, vista de Producción');
    await context.close();
  }

  // ---------- Operario (Luis, Bordado) ----------
  for (const viewport of [{ width: 1280, height: 720 }, { width: 390, height: 844 }, { width: 344, height: 882 }]) {
    const { context, page } = await sesion(browser, { ...cuentas.Operario, viewport });
    await esperar(page.getByRole('heading', { name: 'Mis actividades' }));
    await esperarCarga(page);
    await foto(page, `operario-mis-actividades-${viewport.width}`, `Mis actividades con datos, ${viewport.width}px`);
    await context.close();
  }

  // ---------- Administración (Koto) ----------
  for (const viewport of [{ width: 1280, height: 720 }, { width: 390, height: 844 }]) {
    const { context, page } = await sesion(browser, { ...cuentas['Administración'], viewport });
    await esperar(page.getByRole('heading', { name: 'Panel general' }));
    await esperarCarga(page);
    await foto(page, `admin-panel-${viewport.width}`, `Panel general (Administración), ${viewport.width}px`);
    await page.goto(`${URL_BASE}/#/usuarios`);
    await esperar(page.getByRole('heading', { name: 'Usuarios' }));
    await esperarCarga(page);
    await foto(page, `admin-usuarios-${viewport.width}`, `Usuarios, lista completa, ${viewport.width}px`);
    await page.goto(`${URL_BASE}/#/bitacora`);
    await esperar(page.getByRole('heading', { name: 'Bitácora' }));
    await esperarCarga(page);
    await foto(page, `admin-bitacora-${viewport.width}`, `Bitácora, últimos eventos de todos los trabajos, ${viewport.width}px`);
    await context.close();
  }
  {
    // Diálogo de "Más acciones" y el de "Generar enlace" (cuenta QA desechable, se limpia al final).
    const { context, page } = await sesion(browser, { ...cuentas['Administración'], viewport: { width: 1280, height: 720 } });
    await page.goto(`${URL_BASE}/#/usuarios`);
    await esperarCarga(page);
    const correoDesechable = `qa-ux-captura-${Date.now()}@kotoduo.test`;
    // getByLabel('Nombre') sin "exact" también calza con el buscador agregado en la Fase A de la
    // revisión de UX ("Buscar por nombre o correo"); se precisa el campo del formulario de alta.
    await page.getByLabel('Nombre', { exact: true }).fill('QA Captura UX');
    await page.getByLabel('Correo', { exact: true }).fill(correoDesechable);
    await page.getByRole('button', { name: 'Crear cuenta' }).click();
    const dialogoEnlace = page.locator('dialog.dialogo', { hasText: 'Enlace de primer acceso' });
    await esperar(dialogoEnlace);
    await foto(page, 'admin-dialogo-enlace-primer-acceso', 'Diálogo "Enlace de primer acceso" (cuenta QA desechable; el enlace deja de servir al limpiar los datos de QA)');
    await dialogoEnlace.getByRole('button', { name: 'Cerrar' }).click();
    const fila = page.locator('tr', { hasText: correoDesechable });
    await esperar(fila, 'visible', 20000);
    await fila.locator('summary[aria-label^="Más acciones"]').click();
    await foto(page, 'admin-menu-mas-acciones', 'Menú "Más acciones" abierto en una fila de Usuarios');
    await context.close();
  }
  {
    const { context, page } = await sesion(browser, { ...cuentas['Administración'], viewport: { width: 1280, height: 720 } });
    await page.goto(`${URL_BASE}/#/mi-cuenta`);
    await esperar(page.getByRole('heading', { level: 1 }));
    await esperarCarga(page);
    await foto(page, 'admin-mi-cuenta', '"Mi cuenta" con la sección de verificación en dos pasos');
    await context.close();
  }

  await browser.close();
  fs.writeFileSync(path.join(CARPETA, 'manifiesto.json'), JSON.stringify(manifiesto, null, 2), 'utf8');
  console.log(`\n${manifiesto.length} capturas guardadas en ${CARPETA}`);
}

principal().catch((err) => { console.error('No fue posible completar las capturas:', err.message); process.exit(1); });
