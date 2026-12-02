-- Migración 12: partidos especiales (competición 'ESP').
-- No hay columnas nuevas: un partido especial es una fila normal de `matches` con competition = 'ESP'.
-- Cada jugador elige UNA jugada: 1X2 (1 punto) o marcador exacto (3 puntos, y entonces no hay 1X2).
-- Suma en la clasificación combinada y se desglosa ahí. El resultado que se guarda es el de los 90 minutos.
--
-- Este script crea el Real Ávila – Getafe de la segunda ronda de la Copa del Rey 2026-27
-- (jueves 3 de diciembre de 2026, 19:00 hora peninsular = 18:00 UTC).
-- Para los siguientes se puede usar Panel de admin > Partidos especiales, sin SQL.
--
-- El escudo y el nombre del Getafe se copian de los que ya hay en la web (La Liga); el del Real Ávila es
-- el archivo public/crests/real-avila.png. Se puede ejecutar más de una vez: no duplica nada.

insert into matches (
  id, competition, season, matchday, stage, utc_date, status,
  home_name, away_name, home_crest, away_crest, manual_override
)
values (
  9000001, 'ESP', 2026, 1, 'Copa del Rey · Segunda ronda', '2026-12-03T18:00:00Z', 'TIMED',
  'Real Ávila',
  coalesce(
    (select home_name from matches where home_name ilike '%getafe%' and competition = 'PD' limit 1),
    (select away_name from matches where away_name ilike '%getafe%' and competition = 'PD' limit 1),
    'Getafe'
  ),
  '/crests/real-avila.png',
  coalesce(
    (select home_crest from matches where home_name ilike '%getafe%' and home_crest is not null limit 1),
    (select away_crest from matches where away_name ilike '%getafe%' and away_crest is not null limit 1),
    'https://crests.football-data.org/82.png'
  ),
  true
)
on conflict (id) do nothing;
