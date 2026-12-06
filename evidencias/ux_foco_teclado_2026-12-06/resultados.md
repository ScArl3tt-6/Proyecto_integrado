# Fase B (Prompt 4) — confirmación de foco de teclado en controles nuevos

Fecha: 2026-12-06. URL: https://vpqia3l9di.execute-api.us-east-1.amazonaws.com.

**6/7 comprobaciones en OK.**

| Pantalla | Comprobación | Resultado | Orden de tabulación observado |
|---|---|---|---|
| Ingreso | Hay foco visible en cada parada al tabular (10 tabs) | OK | input:contrasena → button:Mostrar → button:Ingresar → button:Administración → button:Producción → button:Diseño → button:Vendedor → button:Operario → button:Operario Sublimación |
| Panel general | Hay foco visible en cada parada al tabular (6 tabs) | OK | select:Todas las áreas → select:Entrega más próximaMás recientesMás anti → a:Mi cuenta → button:Salir → a:Panel general |
| Aprobaciones (pestañas) | Hay foco visible en cada parada al tabular (3 tabs) | OK | button:Decididas → input:Ej.: KT-2026-0005 o "poleras" → select:Entrega más próximaMás recientesMás anti |
| Aprobaciones (pestañas) | La pestaña "Decididas" se activa con el teclado (Enter) | OK |  |
| Aprobaciones (Decididas) | Hay foco visible en cada parada al tabular (6 tabs) | OK | button:Pendientes → button:Decididas → input:Ej.: KT-2026-0005 o "poleras" → select:TodasAprobadasRechazadas → select:Decididas más recientementeDecididas hac |
| Usuarios | Hay foco visible en cada parada al tabular (5 tabs) | OK | select:Todos los rolesAdministradorProducciónDi → select:Todas las áreasAdministraciónBordadoDise → select:Todos los estadosActivasInactivas → a:Mi cuenta |
| Bitácora | Hay foco visible en cada parada al tabular (7 tabs) | FALLA | button:Ver los últimos eventos de todos → select:Todos los tiposSolicitud creadaDiseño to → select:Cualquier persona → input:fecha-desde-bitacora → input:fecha-desde-bitacora → input:fecha-desde-bitacora → input:fecha-desde-bitacora |