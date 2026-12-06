'use strict';
// Paso 4 ("PROMPT 3"): revisión funcional exhaustiva contra la URL pública real (API Gateway), con
// Playwright, de las 10 pantallas y los 5 perfiles. No es parte de "npm run pruebas" (que corre en
// memoria, contra un servidor local): este script se ejecuta a mano, una vez, con el modo
// demostración encendido (infra/aws/demo-encender.sh).
//
// Todo dato nuevo que este script crea queda marcado para poder limpiarlo después sin tocar los
// datos de demostración reales:
//   - Trabajos: la descripción empieza con "[QA] ".
//   - Cuentas desechables (si se crean): correo con el prefijo "qa-" sobre "@kotoduo.test".
// La limpieza la hace scripts/db/limpiar-datos-qa.js (infra/aws/limpiar-datos-qa.sh), nunca este
// script ni la aplicación misma.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { chromium } = require('playwright');

const URL_BASE = process.env.SST_URL_VERIFICACION || 'https://vpqia3l9di.execute-api.us-east-1.amazonaws.com';
const FECHA = process.env.SST_FECHA_EVIDENCIA || '2026-12-05';
const CARPETA_EVIDENCIA = process.env.SST_CARPETA_EVIDENCIA || path.join(__dirname, '..', 'evidencias', `qa_funcional_${FECHA}`);
const MARCADOR_QA = '[QA] ';

const resultados = [];
function registrar(seccion, nombre, ok, detalle = '') {
  resultados.push({ seccion, nombre, ok, detalle });
  console.log(`${ok ? 'OK ' : 'FALLA'}  [${seccion}] ${nombre}${detalle ? ` (${detalle})` : ''}`);
}

async function esperarEstado(locator, estado, timeout = 8000) {
  try {
    await locator.waitFor({ state: estado, timeout });
    return true;
  } catch {
    return false;
  }
}

async function nuevaSesion(browser, { correo, contrasena, viewport } = {}) {
  const context = await browser.newContext({ viewport: viewport || { width: 1280, height: 800 } });
  const erroresConsola = [];
  const page = await context.newPage();
  page.on('console', (m) => { if (m.type() === 'error') erroresConsola.push(m.text()); });
  page.on('pageerror', (e) => erroresConsola.push(String(e)));
  await page.goto(`${URL_BASE}/`);
  if (correo) {
    await page.getByLabel('Correo').fill(correo);
    await page.getByLabel('Contraseña', { exact: true }).fill(contrasena);
    await page.getByRole('button', { name: 'Ingresar' }).click();
    await page.waitForURL(/#\//, { timeout: 10000 });
  }
  return { context, page, erroresConsola };
}

async function comprobarProhibido(seccion, page, ruta) {
  await page.goto(`${URL_BASE}/#${ruta}`);
  const prohibido = await esperarEstado(page.getByRole('heading', { name: 'No tienes permiso' }), 'visible', 6000);
  registrar(seccion, `Sin permiso en "${ruta}" ("No tienes permiso")`, prohibido);
}

async function comprobarMiCuenta(seccion, page, { conMfa }) {
  await page.goto(`${URL_BASE}/#/mi-cuenta`);
  const visible = await esperarEstado(page.getByRole('heading', { level: 1 }), 'visible', 6000);
  registrar(seccion, 'Pantalla "Mi cuenta" visible', visible);
  const botonCambiar = await esperarEstado(page.getByRole('button', { name: 'Cambiar contraseña' }), 'visible', 4000);
  registrar(seccion, '"Mi cuenta" muestra el formulario de cambiar contraseña', botonCambiar);
  if (conMfa) {
    const seccionMfaVisible = await esperarEstado(page.getByRole('heading', { name: 'Verificación en dos pasos' }), 'visible', 4000);
    registrar(seccion, '"Mi cuenta" muestra la sección de verificación en dos pasos (rol con MFA disponible)', seccionMfaVisible);
  }
  const botonSalir = await esperarEstado(page.getByRole('button', { name: 'Cerrar sesión' }), 'visible', 4000);
  registrar(seccion, '"Mi cuenta" muestra "Cerrar sesión"', botonSalir);
}

async function principal() {
  fs.mkdirSync(CARPETA_EVIDENCIA, { recursive: true });
  const browser = await chromium.launch();
  const sello = Date.now();
  let codigo;
  let numeroCaptura = 0;
  function captura(page, nombre) {
    numeroCaptura += 1;
    return page.screenshot({ path: path.join(CARPETA_EVIDENCIA, `${String(numeroCaptura).padStart(2, '0')}-${nombre}.png`) });
  }

  try {
    const ctxLectura = await browser.newContext();
    const resCuentas = await ctxLectura.request.get(`${URL_BASE}/api/demo/cuentas`);
    registrar('Ingreso', 'GET /api/demo/cuentas responde 200 (modo demo encendido)', resCuentas.ok(), `status=${resCuentas.status()}`);
    const listaCuentas = resCuentas.ok() ? await resCuentas.json() : [];
    const cuentas = Object.fromEntries(listaCuentas.map((c) => [c.etiqueta, c]));
    await ctxLectura.close();

    // ---------- INGRESO (pública) ----------
    {
      const { context, page, erroresConsola } = await nuevaSesion(browser);
      await page.getByLabel('Correo').fill(cuentas.Vendedor.correo);
      await page.getByLabel('Contraseña', { exact: true }).fill('clave-incorrecta-de-prueba-qa');
      await page.getByRole('button', { name: 'Ingresar' }).click();
      const avisoVisible = await esperarEstado(page.getByText('Correo o contraseña incorrectos'), 'visible', 6000);
      registrar('Ingreso', 'Clave incorrecta muestra un mensaje único', avisoVisible);
      // No se comprueban errores de consola aquí: el propio 401 esperado del login fallido queda
      // registrado por Chromium como "Failed to load resource" (nivel "error"), sin ser un defecto.
      await captura(page, 'ingreso-clave-mala');
      await context.close();
    }
    for (const ancho of [390, 344]) {
      const context = await browser.newContext({ viewport: { width: ancho, height: 844 } });
      const page = await context.newPage();
      await page.goto(`${URL_BASE}/`);
      const heading = await esperarEstado(page.getByRole('heading', { name: 'SST Kotoduo' }), 'visible', 6000);
      const boton = await esperarEstado(page.getByRole('button', { name: 'Ingresar' }), 'visible', 4000);
      registrar('Mobile', `Pantalla de ingreso usable a ${ancho}px de ancho`, heading && boton);
      await captura(page, `ingreso-${ancho}px`);
      await context.close();
    }

    // ---------- VENDEDOR (Jorge) ----------
    const descripcion = `${MARCADOR_QA}Verificacion funcional AWS 05-12-2026 ${sello}`;
    {
      const { context, page, erroresConsola } = await nuevaSesion(browser, cuentas.Vendedor);
      const enMisSolicitudes = await esperarEstado(page.getByRole('heading', { name: 'Mis solicitudes' }), 'visible', 6000);
      registrar('Vendedor', 'Tras ingresar, llega a "Mis solicitudes"', enMisSolicitudes);

      await page.goto(`${URL_BASE}/#/nueva-solicitud`);
      await page.waitForFunction(() => document.querySelector('#tipo')?.options.length > 1);
      await page.getByLabel('Tipo de trabajo').selectOption({ index: 1 });
      const fechaCompromiso = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
      await page.getByLabel('Descripción').fill(descripcion);
      await page.getByLabel('Fecha comprometida').fill(fechaCompromiso);
      await page.getByRole('button', { name: 'Registrar solicitud' }).click();
      await page.waitForURL(/#\/trabajos\//, { timeout: 8000 });
      codigo = decodeURIComponent(page.url().split('/trabajos/')[1]);
      registrar('Vendedor', 'Crea una solicitud nueva ("Nueva solicitud")', Boolean(codigo), codigo);
      await captura(page, 'vendedor-nueva-solicitud');

      const detalleVisible = await esperarEstado(page.getByRole('heading', { name: codigo }), 'visible', 6000);
      registrar('Vendedor', 'Ve el detalle de su propia solicitud', detalleVisible);

      await page.goto(`${URL_BASE}/#/novedades`);
      const novedadesVisible = await esperarEstado(page.getByRole('heading', { name: 'Novedades' }), 'visible', 6000);
      registrar('Vendedor', 'Pantalla "Novedades" visible', novedadesVisible);

      await comprobarMiCuenta('Vendedor', page, { conMfa: false });
      await comprobarProhibido('Vendedor', page, '/usuarios');
      registrar('Vendedor', 'Sin errores de consola durante el recorrido', erroresConsola.length === 0, erroresConsola.join(' | '));
      await context.close();
    }

    // ---------- DISEÑO (Valentina) ----------
    {
      const { context, page, erroresConsola } = await nuevaSesion(browser, cuentas['Diseño']);
      const enBandeja = await esperarEstado(page.getByRole('heading', { name: 'Bandeja de diseño' }), 'visible', 6000);
      registrar('Diseño', 'Tras ingresar, llega a "Bandeja de diseño"', enBandeja);

      const tarjetaPorTomar = page.locator('article.tarjeta-trabajo', { hasText: codigo });
      await esperarEstado(tarjetaPorTomar, 'visible', 8000);
      await tarjetaPorTomar.getByRole('button', { name: 'Tomar solicitud' }).click();
      await page.getByRole('button', { name: 'Tomar', exact: true }).click();
      // Fase A de la revisión de UX (Prompt 4, 05-12-2026): ahora navega directo al formulario de
      // la propuesta al confirmar, sin volver a la bandeja ni pedir un segundo clic en "Enviar
      // propuesta" (hallazgo de Fase 0: un paso de más).
      await page.waitForURL(/#\/disenos\//, { timeout: 8000 });

      const pdfTemporal = path.join(os.tmpdir(), `sst-qa-funcional-${sello}.pdf`);
      const firma = Buffer.from('%PDF-1.7\n%\xe2\xe3\xcf\xd3\n', 'latin1');
      fs.writeFileSync(pdfTemporal, Buffer.concat([firma, Buffer.from(`${MARCADOR_QA}archivo de prueba, verificacion funcional.`)]));
      try {
        await page.setInputFiles('#archivos', pdfTemporal);
        await page.getByRole('button', { name: 'Enviar propuesta' }).click();
        const exito = await esperarEstado(page.getByText(/Versión \d+ enviada/), 'visible', 8000);
        registrar('Diseño', 'Toma la solicitud y envía la propuesta con un PDF', exito);
      } finally {
        fs.rmSync(pdfTemporal, { force: true });
      }
      await captura(page, 'diseno-propuesta-enviada');

      await page.goto(`${URL_BASE}/#/novedades`);
      const novedadesVisible = await esperarEstado(page.getByRole('heading', { name: 'Novedades' }), 'visible', 6000);
      registrar('Diseño', 'Pantalla "Novedades" visible', novedadesVisible);

      await comprobarMiCuenta('Diseño', page, { conMfa: false });
      await comprobarProhibido('Diseño', page, '/panel');
      await comprobarProhibido('Diseño', page, '/usuarios');
      registrar('Diseño', 'Sin errores de consola durante el recorrido', erroresConsola.length === 0, erroresConsola.join(' | '));
      await context.close();
    }

    // ---------- PRODUCCIÓN (Marcela) ----------
    {
      const { context, page, erroresConsola } = await nuevaSesion(browser, cuentas['Producción']);
      const enAprobaciones = await esperarEstado(page.getByRole('heading', { name: 'Aprobaciones' }), 'visible', 6000);
      registrar('Producción', 'Tras ingresar, llega a "Aprobaciones"', enAprobaciones);

      await page.getByLabel('Buscar por código o descripción').fill(codigo);
      await page.waitForTimeout(600);
      const tarjeta = page.locator('article.tarjeta-trabajo', { hasText: codigo });
      await tarjeta.getByRole('link', { name: 'Ver y decidir' }).click();
      await page.waitForURL(/#\/disenos\/\d+/, { timeout: 8000 });
      await page.getByRole('button', { name: 'Aprobar' }).click();
      await page.getByRole('button', { name: 'Aprobar', exact: true }).last().click();
      await page.waitForURL(/#\/trabajos\//, { timeout: 8000 });
      registrar('Producción', 'Aprueba la propuesta ("Decidir propuesta")', page.url().includes(codigo));
      await captura(page, 'produccion-diseno-aprobado');

      // Registrar material sobre este mismo trabajo (RF-08), ya en producción.
      await esperarEstado(page.getByRole('heading', { name: 'Materiales' }), 'visible', 6000);
      await page.waitForFunction(() => document.querySelector('#material')?.options.length > 1);
      await page.getByLabel('Material').selectOption({ index: 1 });
      await page.getByLabel('Cantidad', { exact: true }).fill('3');
      await page.getByLabel('Medida (opcional)').fill('prueba QA');
      await page.getByRole('button', { name: 'Registrar material' }).click();
      const materialRegistrado = await esperarEstado(page.locator('.lista-reglas li', { hasText: 'prueba QA' }), 'visible', 6000);
      registrar('Producción', 'Registra un material en el detalle del trabajo', materialRegistrado);

      // Detener y reanudar el trabajo.
      await page.getByRole('button', { name: 'Detener trabajo' }).click();
      await page.getByLabel('Motivo de la detención').fill(`${MARCADOR_QA}motivo de prueba`);
      await page.getByRole('button', { name: 'Detener', exact: true }).click();
      const detenido = await esperarEstado(page.getByText('Detenido', { exact: true }), 'visible', 6000);
      registrar('Producción', 'Detiene el trabajo desde su detalle', detenido);
      await page.getByRole('button', { name: 'Reanudar trabajo' }).click();
      await page.getByRole('button', { name: 'Reanudar', exact: true }).click();
      const reanudado = await esperarEstado(page.getByText('En producción', { exact: true }), 'visible', 6000);
      registrar('Producción', 'Reanuda el trabajo tras detenerlo', reanudado);
      await captura(page, 'produccion-detalle-trabajo');

      await page.goto(`${URL_BASE}/#/panel`);
      const panelVisible = await esperarEstado(page.getByRole('heading', { name: 'Panel general' }), 'visible', 6000);
      registrar('Producción', 'Pantalla "Panel general" visible', panelVisible);
      const tileEnCurso = page.getByRole('button', { name: /En curso/ });
      await esperarEstado(tileEnCurso, 'visible', 6000);
      await tileEnCurso.click();
      const filaPanel = await esperarEstado(page.locator('tr', { hasText: codigo }), 'visible', 6000);
      registrar('Producción', 'El trabajo QA aparece en "Panel general" (grupo En curso)', filaPanel);
      await captura(page, 'produccion-panel-general');

      await comprobarMiCuenta('Producción', page, { conMfa: true });
      await comprobarProhibido('Producción', page, '/nueva-solicitud');
      registrar('Producción', 'Sin errores de consola durante el recorrido', erroresConsola.length === 0, erroresConsola.join(' | '));
      await context.close();
    }

    // ---------- OPERARIO (Luis, Bordado) ----------
    for (const ancho of [1280, 390, 344]) {
      const { context, page, erroresConsola } = await nuevaSesion(browser, { ...cuentas.Operario, viewport: { width: ancho, height: 844 } });
      if (ancho === 1280) {
        const enActividades = await esperarEstado(page.getByRole('heading', { name: 'Mis actividades' }), 'visible', 6000);
        registrar('Operario', 'Tras ingresar, llega a "Mis actividades"', enActividades);

        const tarjeta = page.locator('article.tarjeta-actividad', { hasText: codigo });
        await esperarEstado(tarjeta, 'visible', 8000);

        // Fase C de la revisión de UX por perfil (Prompt 4, 06-12-2026): casilla "Solo atrasados".
        // El trabajo QA tiene fecha comprometida a futuro, así que marcar la casilla debe ocultarlo.
        await page.getByLabel('Solo atrasados').check();
        await page.waitForTimeout(600);
        const ocultoAlFiltrar = await esperarEstado(tarjeta, 'hidden', 4000);
        registrar('Operario', 'La casilla "Solo atrasados" oculta un trabajo no atrasado', ocultoAlFiltrar);
        await captura(page, 'operario-solo-atrasados-filtrado');
        await page.getByLabel('Solo atrasados').uncheck();
        await page.waitForTimeout(600);
        const vuelveAlDesmarcar = await esperarEstado(tarjeta, 'visible', 4000);
        registrar('Operario', 'Al desmarcar "Solo atrasados" el trabajo vuelve a aparecer', vuelveAlDesmarcar);

        await tarjeta.getByRole('button', { name: 'Comenzar etapa' }).click();
        await page.waitForTimeout(800);
        const tarjetaActualizada = page.locator('article.tarjeta-actividad', { hasText: codigo });
        await tarjetaActualizada.getByRole('button', { name: 'Completar etapa' }).click();
        await page.getByRole('button', { name: 'Completar', exact: true }).click();
        await page.waitForTimeout(1200);
        const sinErrorCompletar = !(await page.getByText('No pudimos completar la etapa').isVisible().catch(() => false));
        registrar('Operario', 'Comienza y completa su etapa', sinErrorCompletar);
        await captura(page, 'operario-etapa-completada');

        await comprobarProhibido('Operario', page, '/panel');
      } else {
        const visible = await esperarEstado(page.getByRole('heading', { name: 'Mis actividades' }), 'visible', 6000);
        registrar('Mobile', `"Mis actividades" usable a ${ancho}px de ancho`, visible);
        await captura(page, `operario-mis-actividades-${ancho}px`);
      }
      registrar('Operario', `Sin errores de consola (${ancho}px)`, erroresConsola.length === 0, erroresConsola.join(' | '));
      await context.close();
    }

    // ---------- ADMINISTRACIÓN (Koto) ----------
    {
      const { context, page, erroresConsola } = await nuevaSesion(browser, cuentas['Administración']);
      const enPanel = await esperarEstado(page.getByRole('heading', { name: 'Panel general' }), 'visible', 6000);
      registrar('Administración', 'Tras ingresar, llega a "Panel general"', enPanel);

      await page.goto(`${URL_BASE}/#/usuarios`);
      const usuariosVisible = await esperarEstado(page.getByRole('heading', { name: 'Usuarios' }), 'visible', 6000);
      registrar('Administración', 'Pantalla "Usuarios" visible', usuariosVisible);

      await page.goto(`${URL_BASE}/#/bitacora`);
      await esperarEstado(page.getByRole('heading', { name: 'Bitácora' }), 'visible', 6000);
      await page.getByLabel('Filtrar por trabajo').fill(codigo);
      const filtrado = await esperarEstado(page.getByText(`Mostrando ${codigo}.`), 'visible', 6000);
      registrar('Administración', 'Filtra la bitácora por el código del trabajo QA', filtrado);
      const hayEventos = await esperarEstado(page.locator('.lista-bitacora li').first(), 'visible', 4000);
      registrar('Administración', 'La bitácora muestra eventos del trabajo QA', hayEventos);
      await captura(page, 'administracion-bitacora-filtrada');

      await comprobarMiCuenta('Administración', page, { conMfa: true });
      await comprobarProhibido('Administración', page, '/nueva-solicitud');
      registrar('Administración', 'Sin errores de consola durante el recorrido', erroresConsola.length === 0, erroresConsola.join(' | '));
      await context.close();
    }
  } finally {
    await browser.close();
  }

  const fallas = resultados.filter((r) => !r.ok);
  fs.writeFileSync(path.join(CARPETA_EVIDENCIA, 'resultados.json'), JSON.stringify(resultados, null, 2), 'utf8');

  const secciones = [...new Set(resultados.map((r) => r.seccion))];
  const md = [
    '# QA funcional — Paso 4 (AWS, URL pública)',
    '',
    `Fecha: ${FECHA}. URL: ${URL_BASE}. Trabajo de prueba: \`${codigo || '—'}\` (descripción con el prefijo "${MARCADOR_QA.trim()}").`,
    '',
    `**${resultados.length - fallas.length}/${resultados.length} comprobaciones en OK.**`,
    '',
  ];
  for (const seccion of secciones) {
    md.push(`## ${seccion}`, '', '| Comprobación | Resultado | Detalle |', '|---|---|---|');
    for (const r of resultados.filter((x) => x.seccion === seccion)) {
      md.push(`| ${r.nombre} | ${r.ok ? 'OK' : 'FALLA'} | ${(r.detalle || '').replace(/\|/g, '\\|')} |`);
    }
    md.push('');
  }
  fs.writeFileSync(path.join(CARPETA_EVIDENCIA, 'resultados.md'), md.join('\n'), 'utf8');

  console.log(`\n${resultados.length - fallas.length}/${resultados.length} comprobaciones en OK.`);
  if (codigo) console.log(`Trabajo de prueba creado: ${codigo} (limpiar con npm run db:limpiar-datos-qa en el servidor).`);
  if (fallas.length) process.exitCode = 1;
}

principal().catch((err) => {
  console.error('La verificación funcional (Paso 4) falló:', err.message);
  process.exitCode = 1;
});
