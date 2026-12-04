-- Migración 14: ocultar el partido especial.
-- Un partido especial se oculta solo unas horas DESPUÉS DE TERMINAR (por defecto 24 h; se elige en
-- Panel de admin > Partidos especiales) o a mano cuando quieras. Sus puntos se conservan en la clasificación.
--   special_hidden      true = oculto a mano
--   special_hide_hours  horas tras el final en las que se oculta solo (null = 24, 0 = no ocultar solo)
--   finished_at         cuándo se puso el resultado (lo rellena el panel de admin)
-- Se puede ejecutar más de una vez.

alter table matches add column if not exists special_hidden boolean not null default false;
alter table matches add column if not exists special_hide_hours integer;
alter table matches add column if not exists finished_at timestamptz;
