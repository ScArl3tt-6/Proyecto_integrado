# Vulnerabilidades conocidas

Declaración honesta de riesgos conocidos del despliegue de SST Kotoduo, para la presentación del
11-12-2026. Solo se registran hechos verificados por el equipo o por las herramientas de la Fase 3
(`npm audit`, ESLint con reglas de seguridad, gitleaks, OWASP ZAP, axe-core); nada se asume sin
comprobarlo.

| Riesgo | Dónde | Mitigación actual | Mejora futura |
|---|---|---|---|
| Login de demostración (`SST_MODO_DEMO=1`): cualquiera con la URL pública puede entrar con una de las cuentas de demostración mientras la bandera está encendida. | `GET /api/demo/cuentas`, botones en la pantalla de ingreso (`web/js/pantallas/ingreso.js`). | Apagado por defecto (`SST_MODO_DEMO=0`); responde 404 cuando está apagado, así que ni se puede saber si existe. Excluye cuentas con verificación en dos pasos activa. Se enciende solo para la demostración y se apaga apenas termina (`infra/aws/demo-encender.sh` / `demo-apagar.sh`). | Restringir además por IP de origen (lista blanca) mientras esté encendido, o moverlo a una URL separada que se destruya después de la presentación. |
| `npm audit` (04-12-2026): `cross-spawn` 7.0.0–7.0.6 (crítica, inyección de comandos solo en Windows al generar archivos `.bat`), arrastrada por `argon2`→`cross-env` (dependencia de producción). | `node_modules/cross-spawn` (transitiva). | Corregida con `npm audit fix` (sin cambios de versión mayor); confirmado `npm audit --omit=dev` → 0 vulnerabilidades. El servidor de producción es Linux, donde esta falla ni aplicaba. | Repetir `npm audit` en cada sesión antes de desplegar. |
| `npm audit` (04-12-2026): 21 hallazgos moderados en `minimatch` (vía `jest`→`glob`) y `uuid` (vía `autocannon`→`hyperid`), denegación de servicio y verificación de límites, respectivamente. | Solo `devDependencies` (`jest`, `autocannon`): nunca se instalan en el servidor (`npm ci --omit=dev`) ni corren en producción. | No corregidos a propósito: `npm audit fix --force` exige subir `jest` y `autocannon` a versiones con cambios incompatibles, a días de la presentación. Riesgo real: ninguno en producción (no están en el servidor); el riesgo es solo en las máquinas de desarrollo que ejecutan pruebas/carga. | Planificar la migración de `jest`/`autocannon` a sus versiones mayores con calma, después de la presentación, y volver a medir cobertura. |

Esta tabla se completa en la Fase 3 (seguridad y accesibilidad) con lo que midan `npm audit`,
ESLint, gitleaks, OWASP ZAP y axe-core, y con los riesgos estructurales de la arquitectura elegida
(MongoDB autogestionado, una sola instancia EC2, RDS en una sola zona, sin WAF, límite de 9 MB en
API Gateway, secretos en archivo/Parameter Store).
