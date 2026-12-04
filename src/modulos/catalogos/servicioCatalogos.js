'use strict';

// Catálogos de referencia (tipos de trabajo activos y áreas) para los formularios del front-end
function crearServicioCatalogos({ pg, entorno }) {
  async function obtener() {
    const [tipos, areas, materiales] = await Promise.all([
      pg.query('SELECT id_tipo, nombre FROM tipo_trabajo WHERE activo ORDER BY nombre'),
      pg.query('SELECT id_area, nombre FROM area ORDER BY nombre'),
      pg.query('SELECT id_material, nombre, unidad FROM material ORDER BY nombre'),
    ]);
    // archivoMaxMb (despliegue en AWS, 04-12-2026): para que la pantalla de "Enviar propuesta"
    // muestre y valide el límite real del servidor (15 MB por defecto, 9 en AWS), no uno fijo.
    return { tipos: tipos.rows, areas: areas.rows, materiales: materiales.rows, archivoMaxMb: entorno?.archivoMaxMb || 15 };
  }

  return { obtener };
}

module.exports = { crearServicioCatalogos };
