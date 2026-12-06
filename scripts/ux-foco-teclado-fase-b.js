'use strict';
// Fase B (Prompt 4, 06-12-2026): confirmación de foco de teclado sobre los controles NUEVOS que
// agregó la Fase A (buscadores, filtros, pestañas) — HALLAZGOS_UX.md ya había revisado el resto de
// la aplicación a partir de capturas estáticas y no encontró nada fuera del estilo único de
// `:focus-visible` en `base.css`; este script lo comprueba de verdad, tabulando con el teclado
// contra la URL pública real, solo en las pantallas que cambiaron esta sesión.
//
// No crea ningún dato: solo inicia sesión con las cuentas de demostración y navega/tabula.
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const URL_BASE = process.env.SST_URL_VERIFICACION || 'https://vpqia3l9di.execute-api.us-east-1.amazonaws.com';
const FECHA = process.env.SST_FECHA_EVIDENCIA || '2026-12-06';
const CARPETA_EVIDENCIA = process.env.SST_CARPETA_EVIDENCIA || path.join(__dirname, '..', 'evidencias', `ux_foco_teclado_${FECHA}`);

const resultados = [];
function registrar(pantalla, nombre, ok, detalle = '') {
  resultados.push({ pantalla, nombre, ok, detalle });
  console.log(`${ok ? 'OK ' : 'FALLA'}  [${pantalla}] ${nombre}${detalle ? ` (${detalle})` : ''}`);
}

async function datosFoco(page) {
  return page.evaluate(() => {
    const el = document.activeElement;
    if (!el || el === document.body) return null;
    const estilo = getComputedStyle(el);
    const visible = estilo.outlineStyle !== 'none' && parseFloat(estilo.outlineWidth) > 0;
    return {
      etiqueta: el.tagName.toLowerCase(),
      texto: (el.textContent || el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.id || '').trim().slice(0, 40),
      visible,
    };
  });
}

// Tabula "pasos" veces y comprueba que cada parada tenga un anillo de foco visible (outline real,
// no "none" ni ancho 0) — el mismo criterio en toda la pantalla, porque la regla es una sola
// (`:focus-visible` global en base.css), no por componente.
async function tabularYComprobar(page, pantalla, pasos) {
  let todasVisibles = true;
  let huboEnfoque = false;
  const vistos = [];
  for (let i = 0; i < pasos; i += 1) {
    await page.keyboard.press('Tab');
    const datos = await datosFoco(page);
    if (datos) {
      huboEnfoque = true;
      vistos.push(`${datos.etiqueta}:${datos.texto}`);
      if (!datos.visible) todasVisibles = false;
    }
  }
  registrar(pantalla, `Hay foco visible en cada parada al tabular (${pasos} tabs)`, huboEnfoque && todasVisibles, vistos.join(' → '));
}

async function nuevaSesion(browser, cuentas, etiqueta) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  await page.goto(`${URL_BASE}/`);
  if (etiqueta) {
    await page.getByLabel('Correo').fill(cuentas[etiqueta].correo);
    await page.getByLabel('Contraseña', { exact: true }).fill(cuentas[etiqueta].contrasena);
    await page.getByRole('button', { name: 'Ingresar' }).click();
    await page.waitForURL(/#\//, { timeout: 10000 });
  }
  return { context, page };
}

async function principal() {
  fs.mkdirSync(CARPETA_EVIDENCIA, { recursive: true });
  const browser = await chromium.launch();
  try {
    const ctxLectura = await browser.newContext();
    const resCuentas = await ctxLectura.request.get(`${URL_BASE}/api/demo/cuentas`);
    const cuentas = Object.fromEntries((await resCuentas.json()).map((c) => [c.etiqueta, c]));
    await ctxLectura.close();

    // ---------- INGRESO: rejilla de botones de demostración (Fase A) ----------
    {
      const { context, page } = await nuevaSesion(browser, cuentas, null);
      await page.getByRole('button', { name: 'Vendedor' }).waitFor({ state: 'visible', timeout: 8000 });
      // Primero al campo Correo (clic), luego tabular hacia los botones de demostración.
      await page.getByLabel('Correo').focus();
      await tabularYComprobar(page, 'Ingreso', 10);
      await page.screenshot({ path: path.join(CARPETA_EVIDENCIA, '01-ingreso-foco.png') });
      await context.close();
    }

    // ---------- PANEL GENERAL (Administración): buscador + filtro área + orden (Fase A) ----------
    {
      const { context, page } = await nuevaSesion(browser, cuentas, 'Administración');
      await page.goto(`${URL_BASE}/#/panel`);
      await page.getByRole('heading', { name: 'Panel general' }).waitFor({ state: 'visible', timeout: 8000 });
      await page.getByLabel('Buscar por código o descripción').focus();
      await tabularYComprobar(page, 'Panel general', 6);
      await page.screenshot({ path: path.join(CARPETA_EVIDENCIA, '02-panel-foco.png') });
      await context.close();
    }

    // ---------- APROBACIONES (Producción): pestañas Pendientes/Decididas (Fase A) ----------
    {
      const { context, page } = await nuevaSesion(browser, cuentas, 'Producción');
      await page.getByRole('heading', { name: 'Aprobaciones' }).waitFor({ state: 'visible', timeout: 8000 });
      await page.getByRole('button', { name: 'Pendientes' }).focus();
      await tabularYComprobar(page, 'Aprobaciones (pestañas)', 3);
      // Entra a "Decididas" con el teclado (Enter), no con clic: confirma que la pestaña responde igual.
      await page.getByRole('button', { name: 'Decididas' }).focus();
      await page.keyboard.press('Enter');
      const decididasVisible = await page.getByLabel('Decisión').isVisible().catch(() => false);
      registrar('Aprobaciones (pestañas)', 'La pestaña "Decididas" se activa con el teclado (Enter)', decididasVisible);
      await tabularYComprobar(page, 'Aprobaciones (Decididas)', 6);
      await page.screenshot({ path: path.join(CARPETA_EVIDENCIA, '03-aprobaciones-decididas-foco.png') });
      await context.close();
    }

    // ---------- USUARIOS (Administración): buscador + filtros (Fase A) ----------
    {
      const { context, page } = await nuevaSesion(browser, cuentas, 'Administración');
      await page.goto(`${URL_BASE}/#/usuarios`);
      await page.getByRole('heading', { name: 'Usuarios' }).waitFor({ state: 'visible', timeout: 8000 });
      await page.getByLabel('Buscar por nombre o correo').focus();
      await tabularYComprobar(page, 'Usuarios', 5);
      await page.screenshot({ path: path.join(CARPETA_EVIDENCIA, '04-usuarios-foco.png') });
      await context.close();
    }

    // ---------- BITÁCORA (Administración): filtros nuevos + paginación (Fase A) ----------
    {
      const { context, page } = await nuevaSesion(browser, cuentas, 'Administración');
      await page.goto(`${URL_BASE}/#/bitacora`);
      await page.getByRole('heading', { name: 'Bitácora' }).waitFor({ state: 'visible', timeout: 8000 });
      await page.getByLabel('Filtrar por trabajo').focus();
      await tabularYComprobar(page, 'Bitácora', 7);
      await page.screenshot({ path: path.join(CARPETA_EVIDENCIA, '05-bitacora-foco.png') });
      await context.close();
    }
  } finally {
    await browser.close();
  }

  const fallas = resultados.filter((r) => !r.ok);
  fs.writeFileSync(path.join(CARPETA_EVIDENCIA, 'resultados.json'), JSON.stringify(resultados, null, 2), 'utf8');
  const md = [
    '# Fase B (Prompt 4) — confirmación de foco de teclado en controles nuevos',
    '',
    `Fecha: ${FECHA}. URL: ${URL_BASE}.`,
    '',
    `**${resultados.length - fallas.length}/${resultados.length} comprobaciones en OK.**`,
    '',
    '| Pantalla | Comprobación | Resultado | Orden de tabulación observado |',
    '|---|---|---|---|',
    ...resultados.map((r) => `| ${r.pantalla} | ${r.nombre} | ${r.ok ? 'OK' : 'FALLA'} | ${(r.detalle || '').replace(/\|/g, '\\|')} |`),
  ];
  fs.writeFileSync(path.join(CARPETA_EVIDENCIA, 'resultados.md'), md.join('\n'), 'utf8');
  console.log(`\n${resultados.length - fallas.length}/${resultados.length} comprobaciones en OK.`);
  if (fallas.length) process.exitCode = 1;
}

principal().catch((err) => {
  console.error('La confirmación de foco de teclado (Fase B) falló:', err.message);
  process.exitCode = 1;
});
