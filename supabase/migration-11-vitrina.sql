-- Vitrina de trofeos: cómo la personaliza cada jugador (madera, color del fondo, luz, escudo y lema de la placa).
-- Es un JSON pequeño; null = vitrina por defecto. Las copas no se guardan: salen del archivo de temporadas.
alter table players add column if not exists cabinet jsonb;
