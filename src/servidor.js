'use strict';
const { cargarEntorno } = require('./config/entorno');
const { crearBaseRelacional } = require('./db/postgres');
const { crearBaseDocumental } = require('./db/mongo');
const { crearApp } = require('./app');

async function iniciar() {
  const entorno = cargarEntorno();
  const pg = await crearBaseRelacional(entorno.pgUrl, { ssl: entorno.pgSsl, ca: entorno.pgCa });
  const { db: mongoDb } = await crearBaseDocumental(entorno.mongoUri, entorno.mongoBase);
  const { app } = crearApp({ entorno, pg, mongoDb });
  // Solo en 127.0.0.1: en AWS, Nginx (y detrás de este, API Gateway) es quien recibe tráfico
  // externo; en desarrollo local equivale a "localhost", como antes.
  app.listen(entorno.puerto, '127.0.0.1', () => console.log(`SST Kotoduo API escuchando en 127.0.0.1:${entorno.puerto}`));
}

iniciar().catch((err) => {
  console.error('No fue posible iniciar el servicio:', err.message);
  process.exit(1);
});
