'use strict';
// Verificación en el servidor real de PARTE 2 (administración del sistema por consola, 06-12-2026):
// usa el enlace de primer acceso que entregó "admin:crear" (ejecutado en el servidor, NUNCA
// pegado aquí ni en ningún archivo del repositorio: se lee de un archivo local fuera del
// repositorio) para fijar la contraseña de la cuenta de prueba, confirma que ve
// Usuarios/Bitácora/Panel general y que puede crear una cuenta, y la desactiva (con otra cuenta de
// Administración: una cuenta no puede desactivarse a sí misma). No imprime el enlace ni la
// contraseña en ningún momento. Ejecutar a mano, contra la URL pública, con el servidor ya
// actualizado.
const fs = require('node:fs');
const { chromium } = require('playwright');

const URL_BASE = process.env.SST_URL_VERIFICACION || 'https://vpqia3l9di.execute-api.us-east-1.amazonaws.com';
const CORREO_PRUEBA = process.env.SST_CORREO_ADMIN_PRUEBA || 'qa-admin-prueba@kotoduo.test';
const RUTA_ENLACE = process.env.SST_RUTA_ENLACE_PRIMER_ACCESO;
const CONTRASENA_NUEVA = process.env.SST_CONTRASENA_PRUEBA_ADMIN;

async function esperar(locator, estado = 'visible', timeout = 10000) {
  await locator.waitFor({ state: estado, timeout });
}

async function principal() {
  if (!RUTA_ENLACE) throw new Error('Falta SST_RUTA_ENLACE_PRIMER_ACCESO (archivo con el enlace, nunca impreso en la terminal).');
  if (!CONTRASENA_NUEVA) throw new Error('Falta SST_CONTRASENA_PRUEBA_ADMIN.');
  const contenidoEnlace = fs.readFileSync(RUTA_ENLACE, 'utf8');
  const coincidenciaEnlace = contenidoEnlace.match(/https?:\/\/\S+\/#\/restablecer\/\S+/);
  if (!coincidenciaEnlace) throw new Error('No encontré un enlace de primer acceso en el archivo indicado.');
  const enlace = coincidenciaEnlace[0];

  const browser = await chromium.launch();

  // 1) Usar el enlace de primer acceso para fijar la contraseña.
  const ctxEnlace = await browser.newContext();
  const paginaEnlace = await ctxEnlace.newPage();
  await paginaEnlace.goto(enlace);
  await esperar(paginaEnlace.getByRole('heading', { name: 'Crear una contraseña nueva' }));
  await paginaEnlace.locator('#restablecer-nueva').fill(CONTRASENA_NUEVA);
  await paginaEnlace.locator('#restablecer-repetir').fill(CONTRASENA_NUEVA);
  await paginaEnlace.getByRole('button', { name: 'Guardar contraseña nueva' }).click();
  await esperar(paginaEnlace.getByText('Contraseña actualizada. Ya puedes ingresar con tu contraseña nueva.'));
  console.log('OK  Enlace de primer acceso usado: contraseña nueva guardada (sin imprimirla).');
  await ctxEnlace.close();

  // 2) Ingresar con la cuenta de prueba: ve Panel general, Usuarios y Bitácora, y puede crear una cuenta.
  const ctxAdmin = await browser.newContext();
  const pagina = await ctxAdmin.newPage();
  await pagina.goto(`${URL_BASE}/`);
  await pagina.getByLabel('Correo').fill(CORREO_PRUEBA);
  await pagina.getByLabel('Contraseña', { exact: true }).fill(CONTRASENA_NUEVA);
  await pagina.getByRole('button', { name: 'Ingresar' }).click();
  await pagina.waitForURL(/#\//, { timeout: 10000 });
  console.log('OK  Inicio de sesión con la cuenta de prueba (admin:crear).');

  await pagina.goto(`${URL_BASE}/#/panel`);
  await esperar(pagina.getByRole('heading', { name: 'Panel general' }));
  console.log('OK  Ve "Panel general".');

  await pagina.goto(`${URL_BASE}/#/bitacora`);
  await esperar(pagina.getByRole('heading', { name: 'Bitácora' }));
  console.log('OK  Ve "Bitácora".');

  await pagina.goto(`${URL_BASE}/#/usuarios`);
  await esperar(pagina.getByRole('heading', { name: 'Usuarios' }));
  console.log('OK  Ve "Usuarios".');

  const correoCreada = `qa-creada-por-prueba-${Date.now()}@kotoduo.test`;
  await pagina.getByLabel('Nombre', { exact: true }).fill('[QA] Creada Por Prueba Consola');
  await pagina.getByLabel('Correo', { exact: true }).fill(correoCreada);
  await pagina.getByRole('button', { name: 'Crear cuenta' }).click();
  const dialogoEnlace = pagina.locator('dialog.dialogo', { hasText: 'Enlace de primer acceso' });
  await esperar(dialogoEnlace);
  console.log(`OK  Puede crear una cuenta desde "Usuarios" (${correoCreada}).`);
  await dialogoEnlace.getByRole('button', { name: 'Cerrar' }).click();
  await ctxAdmin.close();

  // 3) Desactivar la cuenta de prueba: una cuenta no puede desactivarse a sí misma, así que se usa
  // la cuenta de demostración de Administración (modo demostración encendido para la presentación).
  const ctxLectura = await browser.newContext();
  const cuentasDemo = await (await ctxLectura.request.get(`${URL_BASE}/api/demo/cuentas`)).json();
  await ctxLectura.close();
  const koto = cuentasDemo.find((c) => c.etiqueta === 'Administración');
  if (!koto) throw new Error('No encontré la cuenta de demostración de Administración para desactivar la cuenta de prueba.');

  const ctxKoto = await browser.newContext();
  const paginaKoto = await ctxKoto.newPage();
  await paginaKoto.goto(`${URL_BASE}/`);
  await paginaKoto.getByLabel('Correo').fill(koto.correo);
  await paginaKoto.getByLabel('Contraseña', { exact: true }).fill(koto.contrasena);
  await paginaKoto.getByRole('button', { name: 'Ingresar' }).click();
  await paginaKoto.waitForURL(/#\//, { timeout: 10000 });
  await paginaKoto.goto(`${URL_BASE}/#/usuarios`);
  await esperar(paginaKoto.getByRole('heading', { name: 'Usuarios' }));
  const filaPrueba = paginaKoto.locator('tr', { hasText: CORREO_PRUEBA });
  await esperar(filaPrueba, 'visible', 20000);
  await filaPrueba.locator('summary[aria-label^="Más acciones"]').click();
  await paginaKoto.getByRole('menuitem', { name: 'Desactivar cuenta' }).click();
  const dialogoConfirmar = paginaKoto.locator('dialog.dialogo', { hasText: 'Desactivar cuenta' });
  await esperar(dialogoConfirmar);
  await dialogoConfirmar.getByRole('button', { name: 'Desactivar' }).click();
  console.log(`OK  Cuenta de prueba (${CORREO_PRUEBA}) desactivada con la cuenta de demostración de Administración.`);
  await ctxKoto.close();

  await browser.close();
  console.log('\nVerificación de admin:crear en el servidor real: todo OK.');
}

principal().catch((err) => { console.error('Fallo en la verificación:', err.message); process.exit(1); });
