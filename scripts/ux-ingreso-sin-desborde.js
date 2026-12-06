'use strict';
// Prueba automática de no desborde (PARTE 1, revisión 06-12-2026): a cada ancho pedido, cada botón
// de demostración y el aviso deben quedar totalmente dentro del rectángulo de la tarjeta de
// ingreso, y la página no debe tener desplazamiento horizontal. Además guarda una captura por
// ancho para revisión visual manual. Se ejecuta a mano, contra un servidor local ya levantado
// (SST_URL_VERIFICACION), una vez con el modo demostración encendido y otra con el modo apagado.
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const URL_BASE = process.env.SST_URL_VERIFICACION || 'http://127.0.0.1:3099';
const FECHA = process.env.SST_FECHA_EVIDENCIA || '2026-12-06';
const CARPETA = process.env.SST_CARPETA_CAPTURAS || path.join(__dirname, '..', 'evidencias', `ux_${FECHA}`, 'login');
const MODO_DEMO_ESPERADO = process.env.SST_VERIFICAR_MODO_DEMO !== '0'; // '0' => se espera apagado
const ANCHOS = [1280, 1024, 768, 390, 344];

fs.mkdirSync(CARPETA, { recursive: true });

function dentroDe(interno, externo) {
  return (
    interno.x >= externo.x - 0.5
    && interno.y >= externo.y - 0.5
    && interno.x + interno.width <= externo.x + externo.width + 0.5
    && interno.y + interno.height <= externo.y + externo.height + 0.5
  );
}

async function principal() {
  const browser = await chromium.launch();
  const fallas = [];

  for (const ancho of ANCHOS) {
    const context = await browser.newContext({ viewport: { width: ancho, height: 900 } });
    const page = await context.newPage();
    await page.goto(`${URL_BASE}/`);
    await page.getByRole('heading', { name: 'SST Kotoduo' }).waitFor({ state: 'visible', timeout: 8000 });

    // El grupo de demostración llega con un api.get() propio (ver ingreso.js): esperar un poco
    // antes de concluir que no está (evita un falso "apagado" por la latencia real de la red,
    // sobre todo contra la URL pública en AWS).
    const grupoDemo = page.getByRole('group', { name: 'Cuentas de demostración' });
    const hayDemo = await grupoDemo.waitFor({ state: 'visible', timeout: 5000 }).then(() => true).catch(() => false);

    if (MODO_DEMO_ESPERADO && !hayDemo) {
      fallas.push(`${ancho}px: se esperaba el modo demostración encendido, pero no aparecieron los botones.`);
    }
    if (!MODO_DEMO_ESPERADO && hayDemo) {
      fallas.push(`${ancho}px: se esperaba el modo demostración apagado, pero aparecieron los botones.`);
    }

    if (MODO_DEMO_ESPERADO && hayDemo) {
      const tarjeta = page.locator('.tarjeta-ingreso');
      const rectTarjeta = await tarjeta.boundingBox();
      if (!rectTarjeta) {
        fallas.push(`${ancho}px: no se pudo medir la tarjeta de ingreso.`);
      } else {
        const rotulo = page.locator('.etiqueta-demo');
        if (!(await dentroDe((await rotulo.boundingBox()) || {}, rectTarjeta))) {
          fallas.push(`${ancho}px: el rótulo "Cuentas de demostración" se sale de la tarjeta.`);
        }
        const botones = await page.locator('.boton-demo').all();
        for (let i = 0; i < botones.length; i += 1) {
          const rectBoton = await botones[i].boundingBox();
          if (!rectBoton || !dentroDe(rectBoton, rectTarjeta)) {
            fallas.push(`${ancho}px: el botón de demostración #${i + 1} se sale de la tarjeta (rect=${JSON.stringify(rectBoton)}, tarjeta=${JSON.stringify(rectTarjeta)}).`);
          }
          if (rectBoton && rectBoton.height < 44) {
            fallas.push(`${ancho}px: el botón de demostración #${i + 1} mide menos de 44px de alto (${rectBoton.height}).`);
          }
        }
        const aviso = page.locator('.aviso-demo-corto');
        const rectAviso = await aviso.boundingBox();
        if (!rectAviso || !dentroDe(rectAviso, rectTarjeta)) {
          fallas.push(`${ancho}px: el aviso de modo demostración se sale de la tarjeta (rect=${JSON.stringify(rectAviso)}, tarjeta=${JSON.stringify(rectTarjeta)}).`);
        }
      }
    }

    // Sin desplazamiento horizontal de página, a ningún ancho.
    const { scrollWidth, clientWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    if (scrollWidth > clientWidth + 1) {
      fallas.push(`${ancho}px: hay desplazamiento horizontal de página (scrollWidth=${scrollWidth}, clientWidth=${clientWidth}).`);
    }

    const sufijo = MODO_DEMO_ESPERADO ? 'demo-on' : 'demo-off';
    await page.screenshot({ path: path.join(CARPETA, `ingreso-${sufijo}-${ancho}.png`), fullPage: true });
    console.log(`  ingreso-${sufijo}-${ancho}.png guardada (modo demo ${hayDemo ? 'visible' : 'no visible'})`);

    await context.close();
  }

  await browser.close();

  if (fallas.length) {
    console.error(`\n${fallas.length} falla(s) de no-desborde:`);
    for (const f of fallas) console.error(`  - ${f}`);
    process.exit(1);
  }
  console.log(`\nSin fallas de desborde en ${ANCHOS.length} anchos (modo demo ${MODO_DEMO_ESPERADO ? 'encendido' : 'apagado'}). Capturas en ${CARPETA}`);
}

principal().catch((err) => { console.error('No fue posible completar la verificación:', err.message); process.exit(1); });
