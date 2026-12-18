# Cambios en la Quiniela · 18 de diciembre de 2026

Cuatro arreglos. Léelo en este orden: primero los tres pasos manuales, luego el detalle de cada
fichero.

---

## Paso 1 · Supabase (obligatorio para el arreglo del PIN)

SQL Editor → New query → pega el contenido de **`supabase/migration-16-limite-pin.sql`** → Run.

Crea la tabla `login_attempts` y una función. Se puede ejecutar sin miedo: si ya existe, no rompe
nada. **Hasta que no lo ejecutes, el límite de intentos no está activo** (la app funciona igual que
ahora, sin bloquear).

## Paso 2 · Vercel (nada obligatorio, pero conviene)

1. Copia `vercel.json` a la raíz del repo. Añade un pase diario del cron como red de seguridad, por
   si el workflow de GitHub se queda parado.
2. Redeploy. El cron de Vercel no hace falta configurarlo en ningún menú: se lee del fichero al
   desplegar. Puedes verlo en Vercel > tu proyecto > Observability > Schedules > Cron Jobs.
3. **Ojo con el plan:** el plan gratuito (Hobby) solo permite crons de una vez al día, y Vercel
   rechaza el despliegue si le pides más. Por eso el fichero pide `0 4 * * *` (una vez al día) y no
   cada 5 minutos. Si algún día pasas a Pro, cambia las dos líneas a `*/5 * * * *` y tendrás los
   resultados al minuto.
4. Vercel manda solo la cabecera `Authorization` con tu `CRON_SECRET` porque esa variable ya existe
   en el proyecto. Si alguna vez la vuelves a pegar, que no lleve espacios ni saltos de línea al
   final: si no coinciden, el cron recibe un 401 y no hace nada.

## Paso 3 · GitHub (subir y borrar)

Sube los ficheros del zip respetando las rutas y **borra a mano estos once** (un zip no puede
borrar nada):

```
index.html
README.txt
sw.js
src/app.js
src/contenido.js
src/quiz.js
src/palettes.js
src/sync.js
src/styles.css
src/temas.css
src/register-sw.js
```

Son de la app 27, que se colaron por error. No los usa nada de la Quiniela (lo he comprobado: ni una
referencia en `src/`, y el `next build` pasa sin ellos).

Después, commit y push. El workflow nuevo se activa solo.

**Tres ficheros del zip empiezan por punto** y algunos programas no los enseñan al descomprimir:
`.gitignore`, `.env.example` y `.github/workflows/sync.yml`. Comprueba que están los tres, sobre todo el
workflow: es el arreglo del cron.

---

## Qué cambia en cada fichero

### 1. El cron que no corría

**`.github/workflows/sync.yml`** (modificado)

Lo que había: `cron: '*/5 * * * *'`, o sea 288 ejecuciones al día. Lo que pasaba de verdad: el
historial de Actions del repo tiene **181 ejecuciones en ~90 días, entre 1 y 5 al día**. GitHub trata
los workflows programados como "best effort" y en repos públicos los recorta y los retrasa. Con dos
pasadas al día, el aviso de "te faltan partidos" (que solo vale en las 3 horas antes del partido)
llegaba a tiempo aproximadamente 1 de cada 4 veces.

Lo que hay ahora: **una ejecución por hora que se queda dentro 55 minutos llamando a la API cada 5
minutos**. Aunque GitHub tarde media hora en arrancarla, la cobertura sigue siendo continua: solo se
pierde un hueco si GitHub se salta una hora entera. Además se corta sola si la web falla seis veces
seguidas, para no machacar.

Los repos públicos no gastan minutos de Actions, así que la hora de runner no cuesta nada.

**`vercel.json`** (nuevo)

Un pase diario a las 04:00 y a las 05:00 UTC (05:00 y 06:00 en Madrid) por si GitHub se para. Los
cron de Vercel no dependen de GitHub y son puntuales dentro de su hora.

**Si quieres la precisión de 5 minutos de verdad**, la alternativa que no depende de ningún plan es
un cron externo gratuito (cron-job.org o similar) apuntando a:

```
GET https://TU-WEB/api/cron/sync
Cabecera: Authorization: Bearer TU_CRON_SECRET
Cada 5 minutos
```

Eso es lo único que da los 5 minutos exactos en el plan gratuito. El workflow nuevo ya te deja muy
cerca sin dar de alta nada.

### 2. El PIN sin límite de intentos

**`supabase/migration-16-limite-pin.sql`** (nuevo)

Tabla `login_attempts` y función `login_failed`. El contador vive en la base de datos, no en memoria
del proceso, porque en Vercel cada petición puede caer en una instancia distinta y un contador en
memoria se reinicia solo. La clave es **el jugador**, no la IP ni el dispositivo: cambiar de red o de
móvil no reinicia la cuenta, y repartir el ataque entre mil IPs sigue sumando contra el mismo
jugador.

Regla: los 4 primeros fallos no bloquean (uno se equivoca al teclear). A partir del quinto, bloqueo
que dobla cada vez: 1 min, 2, 4, 8, 16 y tope de 30 minutos. Un acierto borra el contador. Con eso,
agotar las 10.000 combinaciones de un PIN de 4 cifras deja de ser cosa de minutos.

La función está cerrada a la clave pública: solo el servidor puede llamarla, así que nadie puede
bloquear a un jugador a propósito desde fuera.

Efecto secundario que conviene conocer: cualquiera que sepa el nombre de un jugador y el código de la
pandilla puede meterle 5 PINs falsos y dejarlo bloqueado unos minutos. Es el precio de cualquier
bloqueo, y por eso el tope son 30 minutos y no un día: se cura solo. Si te molesta más el bloqueo que
la fuerza bruta, se cambia el tope en una línea de la migración.

**`src/lib/loginGuard.ts`** (nuevo)

Lee el bloqueo, apunta el fallo y limpia el contador. Si la migración todavía no está ejecutada, no
bloquea nada y no ensucia los logs: la app se comporta como antes.

**`src/app/api/auth/route.ts`** (modificado)

Comprueba el bloqueo **antes** de probar el PIN (así durante el bloqueo no se gasta ni un cálculo de
bcrypt) y cuenta el fallo solo cuando el jugador existe, porque con un nombre inventado no hay PIN
que adivinar.

**`src/app/api/account/route.ts`** (modificado)

El mismo bloqueo al cambiar el PIN, que también pide el PIN actual. Sin esto, el límite del login se
saltaba probando por esta otra ruta.

### 3. El admin que seguía siendo admin

**`src/lib/admin.ts`** (modificado)

`requireAdmin` miraba el rol en la cookie firmada, que dura **180 días**. Quitarle el admin a alguien
(`toggle-admin`) cambiaba la base de datos pero él seguía entrando al panel hasta que caducara su
sesión. Ahora el rol se consulta a la base de datos en cada petición, y además se devuelven el nombre
y la pandilla actuales en vez de los de la cookie. Si el jugador ya no existe (expulsado), la
respuesta es 401 en vez de dejarle a medias.

Se añade `isAdminNow()`, para las rutas que atienden a todo el mundo pero enseñan algo solo al admin.

**`src/app/api/state/route.ts`** (modificado)

`me.admin` sale ahora de la base de datos, así que el panel desaparece del menú en la siguiente
carga y no en 180 días.

**`src/app/api/season-picks/route.ts`** (modificado)

El bloque `admin` de las predicciones de temporada (fecha de cierre, orden oficial) también comprueba
el rol en la base de datos.

Coste: una consulta corta más por petición de admin. Es lo que cuesta que quitar un permiso surta
efecto de verdad.

### 4. Limpieza del repo

**`README.md`** (modificado, era de otra app)

El que había describía "27", una app de hábitos, y enlazaba a `valprimos.github.io/27`. Ahora cuenta
qué es la Quiniela, cómo está montada, qué variables necesita, las migraciones en orden, los roles,
el cron y el script del xG.

**Hay un PENDIENTE dentro:** la URL de la web. El campo homepage del repo apunta a
`https://quiniela2-nine.vercel.app`, que responde `DEPLOYMENT_NOT_FOUND`, y GitHub Pages del repo da
404. No la he puesto porque no sé cuál es la buena: cógela de Vercel > Project > Domains y ponla en
el README y en el campo homepage del repo (About > engranaje).

**`.gitignore`** (nuevo)

No había ninguno. `scripts/README.md` te dice que copies `.env.example` a `.env` con la clave
service-role dentro, y esa clave se salta todo el control de acceso de la base de datos: un
`git add .` despistado la subía a un repo público. Ahora `.env` y `.env.*` están fuera.

**`.env.example`** (nuevo)

No existía, aunque `scripts/README.md` te mandaba copiarlo. Ahora sí, con todas las variables
explicadas y sin ningún valor real.

**`package-lock.json`** (nuevo)

Tampoco había. Sin él, cada despliegue resuelve `next ^15.1.0` a lo último que haya publicado (hoy
15.5.31): un cambio menor de Next podía alterar el comportamiento sin que tú tocaras nada. Este
fichero fija las versiones exactas que he comprobado que compilan.

---

## Ficheros borrados

Los once del Paso 3, todos de la app 27. `index.html` era idéntico byte a byte al que está publicado
en `valprimos.github.io/27` (mismo md5), así que no se pierde nada.

Ojo con uno: el `sw.js` de la raíz era el service worker de la 27, que cachea la web entera y sirve
la copia guardada para siempre. El bueno de la Quiniela es `public/sw.js` (solo push, sin caché) y
ese **no se toca**.

Se quedan `LEEME.txt` y `LEEME-PARTIDO-ESPECIAL.txt`: son documentación de la Quiniela, no de la 27,
y el README nuevo los cita.

---

## Qué NO he tocado

- Nada del repo de GitHub: ni push, ni PR, ni issues. Esto es un zip.
- La lógica de juego: puntuación, pleno, clasificaciones, estadísticas, partidos especiales.
- Los otros problemas del informe (el `/api/h2h` que se trae toda la tabla, `/api/state` leyendo los
  pronósticos de todas las pandillas, la vista `player_points` duplicada, el archivo de temporada sin
  los especiales, las dos fuentes de datos muertas). Ninguno rompe nada hoy; son los siguientes.

## Verificación

- `npx tsc --noEmit` → sin errores.
- `npm run build` → compila y genera las 8 rutas estáticas sin avisos.
- `vercel.json` y `sync.yml` validados como JSON y YAML.
- Comprobado que ningún fichero de `src/` importaba los once borrados.
