'use strict';
// Verificación Paso 1 (modo demostración encendido) y Paso 2 (enlaces generados por Administración)
// del "PROMPT 3", contra la URL pública real (API Gateway). Se ejecuta a mano, una vez, con el modo
// demostración ya encendido en el servidor (infra/aws/demo-encender.sh). No forma parte de
// "npm run pruebas". Ninguna variable con secretos se imprime.
//
// Variables de entorno:
//   SST_URL_VERIFICACION   URL pública a probar (por defecto la URL real de API Gateway)
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const URL_BASE = process.env.SST_URL_VERIFICACION || 'https://vpqia3l9di.execute-api.us-east-1.amazonaws.com';
const CARPETA_EVIDENCIA = process.env.SST_CARPETA_EVIDENCIA || path.join(__dirname, '..', 'evidencias', 'aws_2026-12-05_paso1_paso2');

const resultados = [];
function registrar(nombre, ok, detalle = '') {
  resultados.push({ nombre, ok, detalle });
  console.log(`${ok ? 'OK ' : 'FALLA'}  ${nombre}${detalle ? ` (${detalle})` : ''}`);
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
  const page = context.newPage ? await context.newPage() : null;
  page.on('console', (m) => { if (m.type() === 'error') erroresConsola.push(m.text()); });
  page.on('pageerror', (e) => erroresConsola.push(String(e)));
  await page.goto(`${URL_BASE}/`);
  if (correo) {
    await page.getByLabel('Correo').fill(correo);
    await page.getByLabel('Contraseña', { exact: true }).fill(contrasena);
    await page.getByRole('button', { name: 'Ingresar' }).click();
    await page.waitForURL(/#\/$/, { timeout: 10000 });
  }
  return { context, page, erroresConsola };
}

async function principal() {
  fs.mkdirSync(CARPETA_EVIDENCIA, { recursive: true });
  const browser = await chromium.launch();
  const sello = Date.now();

  try {
    // ---------- PASO 1: modo demostración ----------
    const ctxLectura = await browser.newContext();
    const resCuentas = await ctxLectura.request.get(`${URL_BASE}/api/demo/cuentas`);
    registrar('GET /api/demo/cuentas responde 200 (modo demo encendido)', resCuentas.ok(), `status=${resCuentas.status()}`);
    const cuentas = resCuentas.ok() ? await resCuentas.json() : [];
    await ctxLectura.close();

    {
      const { context, page, erroresConsola } = await nuevaSesion(browser);
      const grupo = page.getByRole('group', { name: 'Cuentas de demostración' });
      const grupoVisible = await esperarEstado(grupo, 'visible', 6000);
      registrar('La pantalla de ingreso muestra los botones de cuentas de demostración', grupoVisible);
      await page.screenshot({ path: path.join(CARPETA_EVIDENCIA, '01-botones-demo.png') });

      for (const cuenta of cuentas) {
        const boton = grupo.getByRole('button', { name: cuenta.etiqueta, exact: true });
        const visible = await esperarEstado(boton, 'visible', 4000);
        if (!visible) { registrar(`Botón demo visible: ${cuenta.etiqueta}`, false); continue; }
        await boton.click();
        const correoRelleno = await page.getByLabel('Correo').inputValue();
        const contrasenaRellena = await page.getByLabel('Contraseña', { exact: true }).inputValue();
        registrar(
          `Botón "${cuenta.etiqueta}" autocompleta correo y contraseña`,
          correoRelleno === cuenta.correo && contrasenaRellena === cuenta.contrasena,
        );
      }
      await context.close();
      registrar('Sin errores de consola al cargar Ingreso y probar los botones demo', erroresConsola.length === 0, erroresConsola.join(' | '));
    }

    // Login real por cada uno de los 5 perfiles pedidos
    const perfiles = ['Vendedor', 'Diseño', 'Producción', 'Operario', 'Administración'];
    for (const etiqueta of perfiles) {
      const cuenta = cuentas.find((c) => c.etiqueta === etiqueta);
      if (!cuenta) { registrar(`Login de demostración funciona: ${etiqueta}`, false, 'cuenta no encontrada en /api/demo/cuentas'); continue; }
      const { context, page, erroresConsola } = await nuevaSesion(browser, cuenta);
      const sesionOk = page.url().includes('#/');
      registrar(`Login de demostración funciona: ${etiqueta}`, sesionOk, page.url());
      registrar(`Sin errores de consola tras ingresar como ${etiqueta}`, erroresConsola.length === 0, erroresConsola.join(' | '));
      await context.close();
    }

    // ---------- PASO 2: enlaces generados por Administración ----------
    const koto = cuentas.find((c) => c.etiqueta === 'Administración');
    const correoDesechable = `qa-paso2-${sello}@kotoduo.test`;
    let idUsuarioDesechable = null;

    {
      const { context, page } = await nuevaSesion(browser, koto);
      await page.goto(`${URL_BASE}/#/usuarios`);
      await esperarEstado(page.getByRole('heading', { name: 'Usuarios' }), 'visible', 6000);

      await page.getByLabel('Nombre').fill('QA Paso2 Desechable');
      await page.getByLabel('Correo').fill(correoDesechable);
      await page.getByLabel('Rol').selectOption('VENDEDOR');
      await page.getByRole('button', { name: 'Crear cuenta' }).click();

      const dialogoEnlace = page.locator('dialog.dialogo', { hasText: 'Enlace de primer acceso' });
      await esperarEstado(dialogoEnlace, 'visible', 8000);
      await esperarEstado(dialogoEnlace.getByLabel('Enlace'), 'visible', 8000);
      const enlacePrimerAcceso = await dialogoEnlace.getByLabel('Enlace').inputValue();
      registrar('Se crea la cuenta desechable y se abre el diálogo con el enlace de primer acceso', Boolean(enlacePrimerAcceso));
      registrar(
        'El enlace de primer acceso usa la URL pública (no localhost)',
        enlacePrimerAcceso.startsWith(URL_BASE) && !enlacePrimerAcceso.includes('localhost'),
        enlacePrimerAcceso.replace(/\/#\/.*/, '/#/...'),
      );
      await page.screenshot({ path: path.join(CARPETA_EVIDENCIA, '02-enlace-primer-acceso.png') });
      await dialogoEnlace.getByRole('button', { name: 'Cerrar' }).click();

      // Tomamos el id de la cuenta recién creada de la tabla, para poder desactivarla al final.
      // "cargar()" (admin.js) vuelve a pedir la lista completa por red tras crear la cuenta; en el
      // servidor real (nube) eso puede tardar más que en local, así que el margen es generoso.
      const filaCreada = page.locator('tr', { hasText: correoDesechable });
      await esperarEstado(filaCreada, 'visible', 20000);
      idUsuarioDesechable = correoDesechable; // la API identifica por correo en nuestras comprobaciones de login

      await context.close();

      // Abrir el enlace de primer acceso SIN sesión (contexto nuevo) y crear la contraseña
      const nuevaContrasena1 = `Prueba-Paso2-${sello}-A`;
      const ctxSinSesion = await browser.newContext();
      const paginaEnlace = await ctxSinSesion.newPage();
      await paginaEnlace.goto(enlacePrimerAcceso);
      const formularioVisible = await esperarEstado(paginaEnlace.getByRole('heading', { name: 'Crear una contraseña nueva' }), 'visible', 8000);
      registrar('El enlace de primer acceso abre "Crear una contraseña nueva" sin sesión', formularioVisible);
      await paginaEnlace.getByLabel('Contraseña nueva', { exact: true }).fill(nuevaContrasena1);
      await paginaEnlace.getByLabel('Repetir contraseña nueva', { exact: true }).fill(nuevaContrasena1);
      await paginaEnlace.getByRole('button', { name: 'Guardar contraseña nueva' }).click();
      const creada = await esperarEstado(paginaEnlace.getByText('Contraseña actualizada'), 'visible', 8000);
      registrar('Se crea la contraseña desde el enlace de primer acceso', creada);
      await paginaEnlace.screenshot({ path: path.join(CARPETA_EVIDENCIA, '03-contrasena-creada.png') });
      await ctxSinSesion.close();

      // Login posterior con la contraseña recién creada
      const { context: ctxLogin1 } = await nuevaSesion(browser, { correo: correoDesechable, contrasena: nuevaContrasena1 });
      registrar('Login posterior al primer acceso funciona con la contraseña elegida', true);
      await ctxLogin1.close();
    }

    {
      // Enlace de restablecimiento (segunda vía, sobre la misma cuenta desechable)
      const { context, page } = await nuevaSesion(browser, koto);
      await page.goto(`${URL_BASE}/#/usuarios`);
      await esperarEstado(page.getByRole('heading', { name: 'Usuarios' }), 'visible', 6000);
      const fila = page.locator('tr', { hasText: correoDesechable });
      const filaLista = await esperarEstado(fila, 'visible', 20000);
      registrar('La cuenta desechable aparece en la lista de "Usuarios" al volver a entrar', filaLista);
      // El <summary> de "menuAcciones" (ui.js) no se expone como rol "button" en Chromium (el
      // <details> que lo envuelve se expone como "group"); se ubica por su atributo aria-label,
      // que sigue siendo el texto accesible real para quien usa un lector de pantalla.
      await fila.locator('summary[aria-label^="Más acciones"]').click();
      await fila.getByRole('menuitem', { name: 'Generar enlace' }).click();

      const dialogoEnlace = page.locator('dialog.dialogo', { hasText: 'restablecer la contraseña' });
      await esperarEstado(dialogoEnlace, 'visible', 8000);
      await esperarEstado(dialogoEnlace.getByLabel('Enlace'), 'visible', 8000);
      const enlaceRestablecer = await dialogoEnlace.getByLabel('Enlace').inputValue();
      registrar('Se genera un enlace de restablecimiento desde "Usuarios"', Boolean(enlaceRestablecer));
      registrar(
        'El enlace de restablecimiento usa la URL pública (no localhost)',
        enlaceRestablecer.startsWith(URL_BASE) && !enlaceRestablecer.includes('localhost'),
        enlaceRestablecer.replace(/\/#\/.*/, '/#/...'),
      );
      await page.screenshot({ path: path.join(CARPETA_EVIDENCIA, '04-enlace-restablecimiento.png') });
      await dialogoEnlace.getByRole('button', { name: 'Cerrar' }).click();

      const nuevaContrasena2 = `Prueba-Paso2-${sello}-B`;
      const ctxSinSesion = await browser.newContext();
      const paginaEnlace = await ctxSinSesion.newPage();
      await paginaEnlace.goto(enlaceRestablecer);
      await esperarEstado(paginaEnlace.getByRole('heading', { name: 'Crear una contraseña nueva' }), 'visible', 8000);
      await paginaEnlace.getByLabel('Contraseña nueva', { exact: true }).fill(nuevaContrasena2);
      await paginaEnlace.getByLabel('Repetir contraseña nueva', { exact: true }).fill(nuevaContrasena2);
      await paginaEnlace.getByRole('button', { name: 'Guardar contraseña nueva' }).click();
      const restablecida = await esperarEstado(paginaEnlace.getByText('Contraseña actualizada'), 'visible', 8000);
      registrar('Se crea la contraseña desde el enlace de restablecimiento', restablecida);
      await ctxSinSesion.close();

      const { context: ctxLogin2 } = await nuevaSesion(browser, { correo: correoDesechable, contrasena: nuevaContrasena2 });
      registrar('Login posterior al restablecimiento funciona con la contraseña elegida', true);
      await ctxLogin2.close();

      // Limpieza: desactivar la cuenta desechable (la app no permite borrar de verdad)
      // El <summary> de "menuAcciones" (ui.js) no se expone como rol "button" en Chromium (el
      // <details> que lo envuelve se expone como "group"); se ubica por su atributo aria-label,
      // que sigue siendo el texto accesible real para quien usa un lector de pantalla.
      await fila.locator('summary[aria-label^="Más acciones"]').click();
      await fila.getByRole('menuitem', { name: 'Desactivar cuenta' }).click();
      await page.getByRole('button', { name: 'Desactivar', exact: true }).last().click();
      await esperarEstado(page.locator('tr', { hasText: correoDesechable }).getByText('Inactiva'), 'visible', 6000);
      registrar('La cuenta desechable del Paso 2 queda desactivada al terminar', true);
      await page.screenshot({ path: path.join(CARPETA_EVIDENCIA, '05-cuenta-desactivada.png') });
      await context.close();

      // Confirma que, ya desactivada, no se puede ingresar con ella
      const resLoginDesactivada = await (await browser.newContext()).request.post(`${URL_BASE}/api/auth/login`, {
        data: { correo: correoDesechable, contrasena: nuevaContrasena2 },
      });
      registrar('Tras desactivarla, la cuenta desechable ya no puede ingresar', resLoginDesactivada.status() === 401, `status=${resLoginDesactivada.status()}`);
    }
  } finally {
    await browser.close();
  }

  const fallas = resultados.filter((r) => !r.ok);
  fs.writeFileSync(
    path.join(CARPETA_EVIDENCIA, 'resultados.txt'),
    resultados.map((r) => `${r.ok ? 'OK ' : 'FALLA'}  ${r.nombre}${r.detalle ? ` (${r.detalle})` : ''}`).join('\n') + '\n',
    'utf8',
  );
  console.log(`\n${resultados.length - fallas.length}/${resultados.length} comprobaciones en OK.`);
  if (fallas.length) process.exitCode = 1;
}

principal().catch((err) => {
  console.error('La verificación Paso 1/Paso 2 falló:', err.message);
  process.exitCode = 1;
});
