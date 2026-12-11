# Administración del sistema

SST Kotoduo no usa un framework con panel de administración propio (como Django u otros): el
perfil **Administración** es una parte más de la aplicación, con sus propias pantallas, su propio
modelo de permisos y, desde el 06-12-2026, su propio camino documentado para crear la primera
cuenta de una instalación real. Este documento responde la pregunta que puede hacer la comisión
evaluadora: *"¿tienen un administrador propio y cómo se crea el primero?"*

## 1. Qué puede hacer el perfil Administración

- **Usuarios**: crear cuentas (con cualquier rol y área), cambiar el rol/área de una cuenta
  existente, activarla o desactivarla, generar un enlace de primer acceso o de restablecimiento de
  contraseña, y desactivar la verificación en dos pasos de otra cuenta (recuperación si esa persona
  perdió su teléfono).
- **Bitácora**: ver los eventos de auditoría de todos los trabajos y cuentas (solo lectura; la
  Bitácora es de solo inserción, nadie la edita ni la borra, ni siquiera Administración).
- **Panel general**: el mismo resumen de todos los trabajos en curso que usa Producción, para tener
  una vista completa del estado del taller.
- Como cualquier otro perfil, también puede ver y usar las pantallas que le correspondan según las
  reglas normales de RBAC (`src/dominio/permisos.js`); no tiene un atajo que salte esas reglas.

**Lo que Administración *no puede* hacer:** fijar ni conocer la contraseña de otra cuenta. No existe
ningún campo "contraseña" en el formulario de alta ni de edición de cuentas — ver sección 3.

## 2. Cómo se crea el primer administrador

El sistema **no trae ninguna cuenta ni contraseña por defecto**. Antes del 06-12-2026, la única
forma de tener una cuenta de Administración era el sembrado de datos de demostración
(`npm run demo:sembrar`), que no corresponde a una instalación real (crea seis cuentas con
contraseñas conocidas por el equipo, pensadas solo para la presentación — ver
`docs/VULNERABILIDADES_CONOCIDAS.md`). Para una instalación real, en el servidor (o en cualquier
máquina con acceso a `/etc/sst-kotoduo/.env` o al `.env` local):

```
npm run admin:crear -- --correo alguien@kotoduo.cl --nombre "Nombre Apellido"
```

Esto crea una cuenta con rol `ADMINISTRADOR` y área `Administración`, **sin contraseña**: genera un
enlace de primer acceso de un solo uso (vence en 30 minutos) y lo imprime **solo en la terminal de
quien ejecuta el comando** — nunca en un archivo, nunca en la Bitácora, nunca en ningún registro.
Quien lo ejecuta debe copiar ese enlace y entregarlo a la persona dueña de la cuenta por un canal
aparte (no por el mismo medio que avisó que la cuenta ya estaba lista). La persona abre el enlace y
elige su propia contraseña ahí; Administración nunca la ve.

Es **idempotente**: si el correo ya existe, no crea una cuenta duplicada y lo dice. El evento queda
en la Bitácora como `CUENTA_CREADA_POR_CONSOLA` (sin ninguna contraseña ni hash).

Solo puede ejecutarlo quien ya tiene acceso al servidor y a las claves de la base de datos (quien
administra la infraestructura, no quien usa la aplicación): **no existe ningún endpoint web** para
este comando, a propósito, para que crear una cuenta de Administración exija ese nivel de acceso.

## 3. Cómo se recupera el acceso si se pierde

Si una persona de Administración pierde el acceso a su cuenta (olvidó la contraseña y era la única
cuenta de Administración que quedaba, por ejemplo), otra persona de Administración puede generarle
un enlace desde la pantalla "Usuarios" → "Generar enlace". Pero si **no queda ninguna** cuenta de
Administración con sesión disponible, hace falta el mismo nivel de acceso que para crear la
primera:

```
npm run admin:enlace -- --correo alguien@kotoduo.cl
```

Genera un enlace de restablecimiento (un solo uso, vence en 30 minutos) para una cuenta de
Administración **existente**, con las mismas reglas que cualquier enlace de restablecimiento: al
usarse, reinicia el contador de intentos fallidos y la espera de bloqueo de esa cuenta
(`servicioAutenticacion.restablecerContrasena`, la misma función que usa la pantalla "Usuarios").
El evento queda en la Bitácora como `ENLACE_GENERADO_POR_CONSOLA`. Igual que `admin:crear`, el
enlace se imprime solo en la terminal de quien lo ejecuta y no hay ningún endpoint web equivalente.

## 4. Por qué este diseño es más seguro

- **Sin cuenta ni contraseña por defecto.** Muchos proyectos solo tienen el administrador por
  defecto de su framework (a veces con una contraseña de fábrica que nadie cambia). Aquí no existe
  ningún usuario hasta que alguien con acceso al servidor lo crea explícitamente.
- **Administración nunca conoce ni fija la contraseña de otra persona.** Toda cuenta (incluidas las
  de Administración) se crea sin contraseña y la persona dueña la elige al abrir su propio enlace.
  Esto reduce el riesgo de que una sola cuenta comprometida (o una persona del equipo con malas
  intenciones) exponga las contraseñas de todo el resto del personal.
- **Los enlaces son de un solo uso y vencen pronto** (30 minutos): robar o interceptar un enlace
  viejo no sirve de nada.
- **El camino de consola exige el mismo nivel de acceso que ya hace falta para leer los secretos del
  servidor** (`/etc/sst-kotoduo/.env`), así que no se agrega una superficie de ataque nueva: quien
  puede crear un administrador ya podía, de todos modos, leer las claves de la base de datos.
- **Todo queda en la Bitácora** (`CUENTA_CREADA_POR_CONSOLA`, `ENLACE_GENERADO_POR_CONSOLA`), sin
  datos sensibles, para que una alta o una recuperación de acceso nunca pase inadvertida.

## 5. Para la comisión evaluadora (resumen en 5 líneas)

SST Kotoduo tiene su propio perfil Administración (pantallas Usuarios, Bitácora y Panel general),
sin ningún framework de terceros de por medio. El sistema no trae cuenta ni contraseña por defecto:
el primer administrador se crea con `npm run admin:crear`, que exige acceso al servidor y entrega
un enlace de primer acceso de un solo uso, nunca una contraseña fijada por nadie más. Si se pierde
el acceso, `npm run admin:enlace` genera un enlace de recuperación con el mismo nivel de exigencia.
Ninguno de los dos comandos tiene endpoint web ni imprime ni guarda secretos fuera de la terminal de
quien los ejecuta. El diseño evita que Administración (o quien comprometa esa cuenta) conozca o fije
la contraseña de cualquier otra persona del sistema.

## 6. Dejar la base lista para presentarle el sistema al cliente (desde el 11-12-2026)

Antes de mostrarle el sistema a Kotoduo (o a la comisión), conviene dejar la base solo con las seis
cuentas de demostración, sin trabajos reales de prueba ni cuentas creadas durante el desarrollo. Hay
un comando pensado para repetirse cada vez que haga falta:

```
npm run respaldo              # 1) respaldo completo primero (confirma que existe en S3)
npm run demo:limpiar -- --si  # 2) borra todo lo que no sea una de las seis cuentas de demostración
```

O, en el servidor, el envoltorio que hace ambos pasos en orden: `infra/aws/demo-limpiar.sh`.

**Qué borra `demo:limpiar`:** todos los trabajos, etapas, diseños, aprobaciones y materiales de
trabajo; todas las sesiones y todos los enlaces de restablecimiento de contraseña (de cualquier
cuenta); todas las propuestas de diseño, los archivos de GridFS y los eventos de la Bitácora en
MongoDB; y cualquier cuenta de `usuario` cuyo correo no sea una de las seis de
`scripts/sembrar-demo.js` (`koto@kotoduo.test`, `marcela@kotoduo.test`, `valentina@kotoduo.test`,
`jorge@kotoduo.test`, `luis@kotoduo.test`, `camila@kotoduo.test`) — con eso se van también cuentas
reales creadas con `admin:crear` para pruebas o para el equipo, si ya no corresponde que sigan ahí.

**Qué *no* toca:** los catálogos (`rol`, `area`, `tipo_trabajo`, `etapa_plantilla`, `material`), el
esquema, y de las seis cuentas de demostración, su contraseña y su secreto MFA (solo se reinician
`intentos_fallidos` y `bloqueado_hasta`, para que ninguna quede bloqueada el día de la
presentación). El modo demostración (`SST_MODO_DEMO`) no se toca: si estaba encendido, sigue
encendido.

Exige `--si` porque borra datos reales sin posibilidad de deshacerlo desde la propia aplicación — el
respaldo del paso 1 es la forma de deshacerlo si algo salió mal. Verifica el resultado con conteos
antes/después (cuentas, trabajos, eventos de Bitácora, propuestas, archivos); si algo no quedó en
cero donde debía, termina con código de error en vez de decir que todo salió bien.
