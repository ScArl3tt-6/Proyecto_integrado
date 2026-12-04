'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const request = require('supertest');
const { generateSync } = require('otplib');
const { crearContexto } = require('../contexto');

// Login de demostración (prompt AWS, 04-12-2026): fila de botones por rol en la pantalla de
// ingreso, solo cuando SST_MODO_DEMO=1. Ver src/modulos/demo/rutasDemo.js.
describe('Login de demostración (SST_MODO_DEMO)', () => {
  const CLAVES = ['koto', 'marcela', 'valentina', 'jorge', 'luis', 'camila'];

  function rutaArchivoTemporal() {
    return path.join(os.tmpdir(), `demo-credenciales-prueba-${crypto.randomBytes(4).toString('hex')}.txt`);
  }

  test('con SST_MODO_DEMO apagado (o ausente), la ruta no existe: 404', async () => {
    const ctx = await crearContexto({ entornoExtra: { modoDemo: false } });
    try {
      const res = await request(ctx.app).get('/api/demo/cuentas');
      expect(res.status).toBe(404);
    } finally {
      await ctx.cerrar();
    }
  });

  test('encendido, devuelve solo las cuentas de .demo-credenciales.txt, con etiqueta y sin datos de la base', async () => {
    const archivo = rutaArchivoTemporal();
    fs.writeFileSync(archivo, '', 'utf8');
    const ctx = await crearContexto({ entornoExtra: { modoDemo: true, archivoCredencialesDemo: archivo } });
    try {
      const lineas = CLAVES.map((clave) => {
        const u = ctx.usuarios[clave];
        return `${u.rol.padEnd(14)} ${u.correo.padEnd(24)} ${u.contrasena}`;
      });
      fs.writeFileSync(archivo, ['Credenciales de demostración de SST Kotoduo', '', ...lineas, ''].join('\n'), 'utf8');

      const res = await request(ctx.app).get('/api/demo/cuentas');
      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(6);

      const etiquetas = res.body.map((c) => c.etiqueta).sort();
      expect(etiquetas).toEqual(['Administración', 'Diseño', 'Operario', 'Operario Sublimación', 'Producción', 'Vendedor'].sort());

      const porCorreo = new Map(res.body.map((c) => [c.correo, c]));
      for (const clave of CLAVES) {
        const u = ctx.usuarios[clave];
        expect(porCorreo.get(u.correo).contrasena).toBe(u.contrasena);
      }
      for (const c of res.body) {
        expect(Object.keys(c).sort()).toEqual(['contrasena', 'correo', 'etiqueta']);
      }
    } finally {
      await ctx.cerrar();
      fs.rmSync(archivo, { force: true });
    }
  });

  test('una cuenta con la verificación en dos pasos activada queda excluida de la lista', async () => {
    const archivo = rutaArchivoTemporal();
    fs.writeFileSync(archivo, '', 'utf8');
    const ctx = await crearContexto({ entornoExtra: { modoDemo: true, archivoCredencialesDemo: archivo } });
    try {
      const lineas = CLAVES.map((clave) => {
        const u = ctx.usuarios[clave];
        return `${u.rol.padEnd(14)} ${u.correo.padEnd(24)} ${u.contrasena}`;
      });
      fs.writeFileSync(archivo, lineas.join('\n'), 'utf8');

      const marcela = await ctx.iniciarSesion('marcela');
      const iniciar = await marcela.post('/api/auth/mfa/iniciar', {});
      const codigo = generateSync({ secret: iniciar.body.secreto });
      expect((await marcela.post('/api/auth/mfa/confirmar', { codigo })).status).toBe(204);

      const res = await request(ctx.app).get('/api/demo/cuentas');
      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(5);
      expect(res.body.map((c) => c.correo)).not.toContain(ctx.usuarios.marcela.correo);
    } finally {
      await ctx.cerrar();
      fs.rmSync(archivo, { force: true });
    }
  });

  test('sin el archivo de credenciales (todavía no se sembró), responde 503 y no revienta', async () => {
    const archivo = rutaArchivoTemporal(); // nunca se crea a propósito
    const ctx = await crearContexto({ entornoExtra: { modoDemo: true, archivoCredencialesDemo: archivo } });
    try {
      const res = await request(ctx.app).get('/api/demo/cuentas');
      expect(res.status).toBe(503);
    } finally {
      await ctx.cerrar();
    }
  });

  test('el HTML estático no contiene ninguna credencial de demostración', () => {
    const indice = fs.readFileSync(path.join(__dirname, '..', '..', 'web', 'index.html'), 'utf8');
    expect(indice).not.toMatch(/kotoduo\.test/);
    expect(indice).not.toMatch(/contrasena/i);
  });
});
