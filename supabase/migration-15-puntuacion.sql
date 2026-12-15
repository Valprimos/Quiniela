-- Migración 15: puntuación configurable.
-- Cada pandilla puede definir cuánto suma cada cosa (1X2, pleno al 15, partidos especiales, posiciones de la
-- clasificación de temporada, premios, finalistas y campeón de la Champions) en Panel de admin > Puntuación.
-- Si una pandilla no ha cambiado nada (o aún no se ha ejecutado este script), se usan los puntos de siempre:
-- 1 por el 1X2, 3 por el marcador exacto, etc.
--
-- config : { sign, pleno, specialSign, specialExact, seasonExact, seasonZone, seasonZoneExact,
--            finalist, champion, awards: { liga_pichichi: 3, ... } }
-- Se puede ejecutar más de una vez.

create table if not exists scoring_settings (
  group_id uuid primary key references groups(id) on delete cascade,
  config jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table scoring_settings enable row level security;
