# Quiniela

La porra de La Liga y la Champions entre amigos. Cada pandilla tiene su código de invitación, sus
jugadores, su clasificación y sus propias reglas de puntuación. Los partidos y los resultados son
comunes a todas las pandillas.

**Web:** PENDIENTE (pon aquí la URL de Vercel; está en Vercel > Project > Domains)

## Qué hay dentro

- **Pronósticos** por jornada, con el pleno al 15 (marcador exacto del penúltimo partido, que se
  recoloca solo si cambia un horario o se aplaza algo).
- **Clasificación** de la jornada, general y combinada (La Liga + Champions + partidos especiales),
  con desglose de puntos por competición.
- **Partidos especiales**: cruces de Copa y similares, creados a mano desde el panel. Suman solo en
  la combinada y se ocultan solos unas horas después de terminar.
- **Estadísticas**: aciertos por tipo de pronóstico, rachas, siamesismo entre jugadores, índice de
  suerte con xG.
- **Predicciones de temporada**: clasificación de La Liga, premios individuales y final de la
  Champions, con votación privada al mejor futbolista del mundo.
- **Vitrina de trofeos** personalizable con las clasificaciones finales de cada temporada.
- **Avisos push** para quien no ha pronosticado, con la antelación que elija cada uno.

## Cómo está montado

| Pieza | Para qué |
| --- | --- |
| Next.js 15 (App Router) + React 19 + TypeScript | La app y su API |
| Supabase (Postgres) | Todos los datos. Solo el servidor accede, con la clave service-role |
| football-data.org | Calendario y resultados de La Liga y Champions |
| Sofascore (`scripts/import-xg.py`, a mano) | El xG del índice de suerte |
| Vercel | Dónde vive |
| GitHub Actions | El reloj que sincroniza resultados y manda avisos |

## Poner en marcha

```bash
npm install
cp .env.example .env      # y rellénalo
npm run dev               # http://localhost:3000
```

Comprobaciones:

```bash
npm run typecheck   # tsc --noEmit
npm run build
```

### Base de datos

**Instalación nueva:** ejecuta `supabase/schema.sql` y después, en orden,
`migration-11-vitrina.sql`, `migration-12-partidos-especiales.sql`, `migration-14-ocultar-especial.sql`,
`migration-15-puntuacion.sql` y `migration-16-limite-pin.sql`.
(`migration-13-quitar-duplicado-avila.sql` es una limpieza de un partido concreto: en una base nueva
no hace nada.)

**Base que ya está en marcha:** las migraciones son acumulativas y se ejecutan una sola vez cada una,
en orden, en Supabase > SQL Editor. Si te falta alguna, la app lo dice con un mensaje claro en vez de
romperse (por ejemplo, "Falta ejecutar la migración de la foto de perfil").

### Variables de entorno

Están todas explicadas en `.env.example`. En Vercel van en Project > Settings > Environment Variables,
y hay que **redeployar** después de cambiarlas. La única que no puede faltar para que la app arranque
es `SESSION_SECRET`; sin `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` no hay datos.

## Roles

- **Admin de pandilla**: gestiona su pandilla (jugadores, PIN, pronósticos, premios, copia de
  seguridad). Cualquiera que crea una pandilla es admin de ella.
- **Administrador general**: el único que toca lo compartido (resultados, cierres de jornada, pleno,
  xG, partidos especiales). Por defecto es el admin de la pandilla más antigua. Para fijarlo, pon los
  ids de jugador en `SUPERADMIN_PLAYER_IDS`.

## Resultados y avisos

`.github/workflows/sync.yml` llama cada 5 minutos a `/api/cron/sync` (resultados) y a
`/api/cron/notify` (avisos de "te faltan partidos"), con el secreto `CRON_SECRET`. Necesita dos
secretos en el repo: `APP_URL` y `CRON_SECRET`.

`vercel.json` añade además un pase diario por si el workflow de GitHub se queda parado. El plan
gratuito de Vercel no permite crons más frecuentes que una vez al día; con plan Pro se puede poner
`*/5 * * * *` y entonces el cron de Vercel es la mejor opción.

Los resultados también se actualizan cuando alguien abre la app: `/api/state` sincroniza si los datos
tienen más de 3 horas (2 minutos si hay un partido en juego).

## xG

`scripts/import-xg.py` baja el xG de Sofascore y lo guarda en `matches`. Se ejecuta **a mano** en el
ordenador después de cada jornada: Sofascore bloquea las IPs de centros de datos, así que no puede
correr en Vercel ni en GitHub Actions. Instrucciones en `scripts/README.md`.

## Notas de versiones anteriores

- `LEEME.txt`: el cambio a administrador general y cómo configurarlo.
- `LEEME-PARTIDO-ESPECIAL.txt`: cómo funcionan los partidos especiales.

## Un aviso

Este repositorio es público. El código está bien, pero no metas aquí nada que no quieras que se lea:
ni `.env`, ni claves, ni datos de jugadores. Para secretos, variables de entorno de Vercel.
