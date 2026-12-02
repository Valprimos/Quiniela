-- Migración 13: quitar el Real Ávila – Getafe duplicado (el que sale como "Champions · Eliminatoria").
-- El partido bueno es el especial (competición 'ESP', migración 12). Esta otra fila es una copia guardada como
-- Champions: sale repetida en "Próximos partidos", aparece en la pestaña Champions y, si se pronostica ahí,
-- sumaría puntos dos veces. Se borra junto con los pronósticos que tenga (tendrás que pronosticar en el especial).
--
-- Antes de borrar, esto muestra lo que va a quitar (debería salir solo esa fila, con competition distinta de 'ESP'):
select id, competition, matchday, stage, utc_date, home_name, away_name
from matches
where competition <> 'ESP' and home_name ilike '%vila%' and away_name ilike '%getafe%'
  and utc_date >= '2026-12-02' and utc_date < '2026-12-05';

delete from matches
where competition <> 'ESP' and home_name ilike '%vila%' and away_name ilike '%getafe%'
  and utc_date >= '2026-12-02' and utc_date < '2026-12-05';
