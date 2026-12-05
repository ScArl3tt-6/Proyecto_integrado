'use strict';
// Paso 6 (prompt 2, 04-12-2026): verificación de extremo a extremo contra el servidor real en AWS,
// con Playwright y el encabezado X-Origin-Verify en las solicitudes. No es parte de "npm run
// pruebas" (que corre en memoria, contra el servidor LOCAL): este script se ejecuta a mano, una
// vez, contra la URL pública, con el modo de demostración encendido solo mientras dura la prueba.
//
// Variables de entorno (ninguna se imprime):
//   SST_URL_VERIFICACION    URL base a probar (por defecto http://18.211.57.43; con API Gateway
//                           delante, la URL pública HTTPS)
//   SST_URL_ORIGEN_DIRECTO  URL del origen (Nginx) para comprobar que sigue exigiendo el secreto
//                           incluso sin pasar por API Gateway (por defecto http://18.211.57.43)
//   SST_ORIGEN_SECRETO      secreto de X-Origin-Verify (léelo de un archivo, nunca lo escribas
//                           aquí). Opcional: si no se da, no se agrega a las solicitudes contra
//                           SST_URL_VERIFICACION (caso de API Gateway, que lo agrega él mismo en
//                           su integración); siempre se usa, en cambio, contra SST_URL_ORIGEN_DIRECTO.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { chromium } = require('playwright');

const URL_BASE = process.env.SST_URL_VERIFICACION || 'http://18.211.57.43';
const URL_ORIGEN_DIRECTO = process.env.SST_URL_ORIGEN_DIRECTO || 'http://18.211.57.43';
const SECRETO_ORIGEN = process.env.SST_ORIGEN_SECRETO || null;
const CARPETA_EVIDENCIA = process.env.SST_CARPETA_EVIDENCIA || path.join(__dirname, '..', 'evidencias', 'aws_2026-12-04');

function encabezadosOrigen() {
  return SECRETO_ORIGEN ? { 'X-Origin-Verify': SECRETO_ORIGEN } : {};
}

const resultados = [];
function registrar(nombre, ok, detalle = '') {
  resultados.push({ nombre, ok, detalle });
  console.log(`${ok ? 'OK ' : 'FALLA'}  ${nombre}${detalle ? ` (${detalle})` : ''}`);
}

// A diferencia de locator.isVisible()/isHidden() (que miran el estado ACTUAL, sin esperar), esto
// reintenta hasta que el estado buscado aparezca o se agote el tiempo: lo que se necesita para
// comprobar un aviso que el servidor tarda unos milisegundos en mostrar tras un clic.
async function esperarEstado(locator, estado, timeout = 8000) {
  try {
    await locator.waitFor({ state: estado, timeout });
    return true;
  } catch {
    return false;
  }
}

async function obtenerCuentasDemo(context) {
  const res = await context.request.get(`${URL_BASE}/api/demo/cuentas`);
  if (!res.ok()) throw new Error(`GET /api/demo/cuentas -> ${res.status()} (¿está encendido SST_MODO_DEMO?)`);
  const cuentas = await res.json();
  return Object.fromEntries(cuentas.map((c) => [c.etiqueta, c]));
}

async function nuevaSesion(browser, { correo, contrasena, viewport }) {
  const context = await browser.newContext({ extraHTTPHeaders: encabezadosOrigen(), viewport: viewport || { width: 1280, height: 800 } });
  const page = await context.newPage();
  await page.goto(`${URL_BASE}/`);
  await page.getByLabel('Correo').fill(correo);
  await page.getByLabel('Contraseña', { exact: true }).fill(contrasena);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await page.waitForURL(/#\/$/, { timeout: 10000 });
  return { context, page };
}

async function principal() {
  fs.mkdirSync(CARPETA_EVIDENCIA, { recursive: true });
  const browser = await chromium.launch();

  try {
    // 1) El origen (Nginx) sigue exigiendo el secreto incluso sin pasar por API Gateway
    const ctxSinEncabezado = await browser.newContext();
    const resSinEncabezado = await ctxSinEncabezado.request.get(`${URL_ORIGEN_DIRECTO}/`);
    registrar('Origen directo sin X-Origin-Verify responde 403', resSinEncabezado.status() === 403, `status=${resSinEncabezado.status()} (${URL_ORIGEN_DIRECTO})`);
    await ctxSinEncabezado.close();

    // Contexto para leer las cuentas de demostración (con el secreto solo si se dio uno: ver
    // encabezadosOrigen; contra API Gateway no hace falta, lo agrega la propia integración)
    const ctxLectura = await browser.newContext({ extraHTTPHeaders: encabezadosOrigen() });
    const cuentas = await obtenerCuentasDemo(ctxLectura);
    registrar('Lectura de /api/demo/cuentas (modo demo encendido)', Object.keys(cuentas).length === 6, `${Object.keys(cuentas).length} cuentas`);
    await ctxLectura.close();

    // 2) Login con clave mala -> mensaje único
    {
      const context = await browser.newContext({ extraHTTPHeaders: encabezadosOrigen() });
      const page = await context.newPage();
      await page.goto(`${URL_BASE}/`);
      await page.getByLabel('Correo').fill(cuentas.Vendedor.correo);
      await page.getByLabel('Contraseña', { exact: true }).fill('clave-incorrecta-de-prueba-1');
      await page.getByRole('button', { name: 'Ingresar' }).click();
      const avisoVisible = await esperarEstado(page.getByText('Correo o contraseña incorrectos'), 'visible');
      registrar('Login con clave mala muestra un mensaje único (no revela si la cuenta existe)', avisoVisible);
      await page.screenshot({ path: path.join(CARPETA_EVIDENCIA, '01-login-clave-mala.png') });
      await context.close();
    }

    // 3) Recorrido completo: Jorge (Vendedor) crea la solicitud
    let codigo;
    const fechaCompromiso = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
    const descripcion = `Verificacion E2E AWS 04-12-2026 ${Date.now()}`;
    {
      const { context, page } = await nuevaSesion(browser, cuentas.Vendedor);
      await page.goto(`${URL_BASE}/#/nueva-solicitud`);
      await page.waitForFunction(() => document.querySelector('#tipo')?.options.length > 1);
      await page.getByLabel('Tipo de trabajo').selectOption({ index: 1 }); // id_tipo 1 = Bordado (área de Luis)

      // 6) Texto con <script> rechazado, antes de enviar la solicitud real
      await page.getByLabel('Descripción').fill('<script>alert(1)</script>');
      await page.getByLabel('Fecha comprometida').fill(fechaCompromiso);
      await page.getByRole('button', { name: 'Registrar solicitud' }).click();
      const errorScript = await esperarEstado(page.getByText('No se permiten los caracteres'), 'visible', 4000);
      registrar('Texto con <script> rechazado en "Nueva solicitud"', errorScript);

      await page.getByLabel('Descripción').fill(descripcion);
      await page.getByRole('button', { name: 'Registrar solicitud' }).click();
      await page.waitForURL(/#\/trabajos\//, { timeout: 8000 });
      codigo = decodeURIComponent(page.url().split('/trabajos/')[1]);
      registrar('Jorge (Vendedor) crea una solicitud nueva', Boolean(codigo), codigo);
      await page.screenshot({ path: path.join(CARPETA_EVIDENCIA, '02-nueva-solicitud.png') });

      // La cookie de sesión debe quedar "Secure" si y solo si la conexión real es HTTPS (ver
      // src/modulos/auth/rutasAutenticacion.js, req.secure): contra API Gateway (HTTPS) debe ser
      // true; contra el origen directo por HTTP debe ser false. Nunca al revés.
      const cookieAcceso = (await context.cookies()).find((c) => c.name === 'sst_acceso');
      const esperaSegura = URL_BASE.startsWith('https://');
      registrar(
        'La cookie de sesión queda "Secure" según corresponde a la conexión',
        Boolean(cookieAcceso) && cookieAcceso.secure === esperaSegura,
        `secure=${cookieAcceso?.secure}, esperado=${esperaSegura}`,
      );
      await context.close();
    }

    // 4) Valentina (Diseño) toma la solicitud y envía la propuesta con un PDF pequeño
    {
      const { context, page } = await nuevaSesion(browser, cuentas['Diseño']);
      await page.goto(`${URL_BASE}/#/bandeja-diseno`);
      const tarjetaPorTomar = page.locator('article.tarjeta-trabajo').filter({ hasText: codigo });
      await tarjetaPorTomar.getByRole('button', { name: 'Tomar solicitud' }).click();
      await page.getByRole('button', { name: 'Tomar', exact: true }).click(); // confirmación del diálogo
      await page.waitForTimeout(500);

      // Tras tomarla, la misma tarjeta (ya en "En diseño") trae el enlace "Enviar propuesta":
      // se busca de nuevo, dentro de ESTA tarjeta (puede haber otros trabajos de demostración en
      // el mismo estado, con su propio enlace).
      const tarjetaEnDiseno = page.locator('article.tarjeta-trabajo').filter({ hasText: codigo });
      await tarjetaEnDiseno.getByRole('link', { name: 'Enviar propuesta' }).click();
      await page.waitForURL(/#\/disenos\//, { timeout: 8000 });

      const pdfTemporal = path.join(os.tmpdir(), `sst-verificacion-${Date.now()}.pdf`);
      const firma = Buffer.from('%PDF-1.7\n%\xe2\xe3\xcf\xd3\n', 'latin1');
      fs.writeFileSync(pdfTemporal, Buffer.concat([firma, Buffer.from('Verificacion E2E AWS, archivo pequeno de prueba.')]));
      try {
        await page.setInputFiles('#archivos', pdfTemporal);
        await page.getByRole('button', { name: 'Enviar propuesta' }).click();
        const exito = await esperarEstado(page.getByText(/Versión \d+ enviada/), 'visible');
        registrar('Valentina (Diseño) envía la propuesta con un PDF pequeño', exito);
      } finally {
        fs.rmSync(pdfTemporal, { force: true });
      }
      await page.screenshot({ path: path.join(CARPETA_EVIDENCIA, '03-propuesta-enviada.png') });
      await context.close();
    }

    // 5) Marcela (Producción) aprueba el diseño
    {
      const { context, page } = await nuevaSesion(browser, cuentas['Producción']);
      await page.goto(`${URL_BASE}/#/aprobaciones`);
      await page.getByLabel('Buscar por código o descripción').fill(codigo);
      await page.waitForTimeout(600); // espera del debounce de búsqueda (conEspera)
      const tarjeta = page.locator('article.tarjeta-trabajo').filter({ hasText: codigo });
      await tarjeta.getByRole('link', { name: 'Ver y decidir' }).click();
      await page.waitForURL(/#\/disenos\/\d+/, { timeout: 8000 });
      await page.getByRole('button', { name: 'Aprobar' }).click();
      await page.getByRole('button', { name: 'Aprobar', exact: true }).last().click(); // confirmación del diálogo
      await page.waitForURL(/#\/trabajos\//, { timeout: 8000 });
      const aprobado = page.url().includes(`/trabajos/${encodeURIComponent(codigo)}`) || page.url().includes(codigo);
      registrar('Marcela (Producción) aprueba la propuesta', aprobado);
      await page.screenshot({ path: path.join(CARPETA_EVIDENCIA, '04-diseno-aprobado.png') });
      await context.close();
    }

    // 6) Luis (Operario, Bordado): comienza y completa la etapa; sin permiso en #/panel
    {
      const { context, page } = await nuevaSesion(browser, cuentas.Operario);
      await page.goto(`${URL_BASE}/#/mis-actividades`);
      const tarjeta = page.locator('article.tarjeta-actividad').filter({ hasText: codigo });
      await tarjeta.getByRole('button', { name: 'Comenzar etapa' }).click();
      await page.waitForTimeout(800);
      const tarjetaActualizada = page.locator('article.tarjeta-actividad').filter({ hasText: codigo });
      await tarjetaActualizada.getByRole('button', { name: 'Completar etapa' }).click();
      await page.getByRole('button', { name: 'Completar', exact: true }).click(); // confirmación del diálogo
      // Tras la confirmación, se espera a que la solicitud al servidor termine (con éxito o con el
      // aviso de error) antes de comprobar que el aviso de error nunca apareció.
      await page.waitForTimeout(1200);
      const completado = !(await page.getByText('No pudimos completar la etapa').isVisible());
      registrar('Luis (Operario, Bordado) comienza y completa la etapa', completado);
      await page.screenshot({ path: path.join(CARPETA_EVIDENCIA, '05-etapa-completada.png') });

      await page.goto(`${URL_BASE}/#/panel`);
      const sinPermiso = await esperarEstado(page.getByRole('heading', { name: 'No tienes permiso' }), 'visible', 6000);
      registrar('Luis (Operario) sin permiso en #/panel ("No tienes permiso")', sinPermiso);
      await page.screenshot({ path: path.join(CARPETA_EVIDENCIA, '06-operario-sin-permiso-panel.png') });
      await context.close();
    }

    // 7) Vista a 390 px (pantalla de ingreso)
    {
      const context = await browser.newContext({ extraHTTPHeaders: encabezadosOrigen(), viewport: { width: 390, height: 844 } });
      const page = await context.newPage();
      await page.goto(`${URL_BASE}/`);
      const visible = await esperarEstado(page.getByRole('heading', { name: 'SST Kotoduo' }), 'visible', 6000);
      const botonVisible = await esperarEstado(page.getByRole('button', { name: 'Ingresar' }), 'visible', 4000);
      registrar('Pantalla de ingreso usable a 390 px de ancho', visible && botonVisible);
      await page.screenshot({ path: path.join(CARPETA_EVIDENCIA, '07-ingreso-390px.png') });
      await context.close();
    }
  } finally {
    await browser.close();
  }

  const fallas = resultados.filter((r) => !r.ok);
  fs.writeFileSync(
    path.join(CARPETA_EVIDENCIA, 'paso6_resultados.txt'),
    resultados.map((r) => `${r.ok ? 'OK ' : 'FALLA'}  ${r.nombre}${r.detalle ? ` (${r.detalle})` : ''}`).join('\n') + '\n',
    'utf8',
  );
  console.log(`\n${resultados.length - fallas.length}/${resultados.length} comprobaciones en OK.`);
  if (fallas.length) process.exitCode = 1;
}

principal().catch((err) => {
  console.error('La verificación E2E falló:', err.message);
  process.exitCode = 1;
});
