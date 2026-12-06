# QA funcional — Paso 4 (AWS, URL pública)

Fecha: 2026-12-06_fase-c. URL: https://vpqia3l9di.execute-api.us-east-1.amazonaws.com. Trabajo de prueba: `KT-2026-0008` (descripción con el prefijo "[QA]").

**55/55 comprobaciones en OK.**

## Ingreso

| Comprobación | Resultado | Detalle |
|---|---|---|
| GET /api/demo/cuentas responde 200 (modo demo encendido) | OK | status=200 |
| Clave incorrecta muestra un mensaje único | OK |  |

## Mobile

| Comprobación | Resultado | Detalle |
|---|---|---|
| Pantalla de ingreso usable a 390px de ancho | OK |  |
| Pantalla de ingreso usable a 344px de ancho | OK |  |
| "Mis actividades" usable a 390px de ancho | OK |  |
| "Mis actividades" usable a 344px de ancho | OK |  |

## Vendedor

| Comprobación | Resultado | Detalle |
|---|---|---|
| Tras ingresar, llega a "Mis solicitudes" | OK |  |
| Crea una solicitud nueva ("Nueva solicitud") | OK | KT-2026-0008 |
| Ve el detalle de su propia solicitud | OK |  |
| Pantalla "Novedades" visible | OK |  |
| Pantalla "Mi cuenta" visible | OK |  |
| "Mi cuenta" muestra el formulario de cambiar contraseña | OK |  |
| "Mi cuenta" muestra "Cerrar sesión" | OK |  |
| Sin permiso en "/usuarios" ("No tienes permiso") | OK |  |
| Sin errores de consola durante el recorrido | OK |  |

## Diseño

| Comprobación | Resultado | Detalle |
|---|---|---|
| Tras ingresar, llega a "Bandeja de diseño" | OK |  |
| Toma la solicitud y envía la propuesta con un PDF | OK |  |
| Pantalla "Novedades" visible | OK |  |
| Pantalla "Mi cuenta" visible | OK |  |
| "Mi cuenta" muestra el formulario de cambiar contraseña | OK |  |
| "Mi cuenta" muestra "Cerrar sesión" | OK |  |
| Sin permiso en "/panel" ("No tienes permiso") | OK |  |
| Sin permiso en "/usuarios" ("No tienes permiso") | OK |  |
| Sin errores de consola durante el recorrido | OK |  |

## Producción

| Comprobación | Resultado | Detalle |
|---|---|---|
| Tras ingresar, llega a "Aprobaciones" | OK |  |
| Aprueba la propuesta ("Decidir propuesta") | OK |  |
| Registra un material en el detalle del trabajo | OK |  |
| Detiene el trabajo desde su detalle | OK |  |
| Reanuda el trabajo tras detenerlo | OK |  |
| Pantalla "Panel general" visible | OK |  |
| El trabajo QA aparece en "Panel general" (grupo En curso) | OK |  |
| Pantalla "Mi cuenta" visible | OK |  |
| "Mi cuenta" muestra el formulario de cambiar contraseña | OK |  |
| "Mi cuenta" muestra la sección de verificación en dos pasos (rol con MFA disponible) | OK |  |
| "Mi cuenta" muestra "Cerrar sesión" | OK |  |
| Sin permiso en "/nueva-solicitud" ("No tienes permiso") | OK |  |
| Sin errores de consola durante el recorrido | OK |  |

## Operario

| Comprobación | Resultado | Detalle |
|---|---|---|
| Tras ingresar, llega a "Mis actividades" | OK |  |
| La casilla "Solo atrasados" oculta un trabajo no atrasado | OK |  |
| Al desmarcar "Solo atrasados" el trabajo vuelve a aparecer | OK |  |
| Comienza y completa su etapa | OK |  |
| Sin permiso en "/panel" ("No tienes permiso") | OK |  |
| Sin errores de consola (1280px) | OK |  |
| Sin errores de consola (390px) | OK |  |
| Sin errores de consola (344px) | OK |  |

## Administración

| Comprobación | Resultado | Detalle |
|---|---|---|
| Tras ingresar, llega a "Panel general" | OK |  |
| Pantalla "Usuarios" visible | OK |  |
| Filtra la bitácora por el código del trabajo QA | OK |  |
| La bitácora muestra eventos del trabajo QA | OK |  |
| Pantalla "Mi cuenta" visible | OK |  |
| "Mi cuenta" muestra el formulario de cambiar contraseña | OK |  |
| "Mi cuenta" muestra la sección de verificación en dos pasos (rol con MFA disponible) | OK |  |
| "Mi cuenta" muestra "Cerrar sesión" | OK |  |
| Sin permiso en "/nueva-solicitud" ("No tienes permiso") | OK |  |
| Sin errores de consola durante el recorrido | OK |  |
