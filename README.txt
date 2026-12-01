QUINIELA · PARTIDO ESPECIAL ÁVILA–GETAFE

CONTENIDO
Este ZIP contiene solo los archivos modificados para añadir el partido especial de Copa, su escudo y los cambios de puntuación. No incluye dependencias ni sustituye el proyecto entero.

CÓMO APLICARLO
1. Descomprime el ZIP en la carpeta raíz del proyecto y combina los archivos manteniendo sus carpetas.
2. En Supabase, abre SQL Editor y ejecuta supabase/migration-12-partidos-especiales.sql una sola vez. Debes tener aplicadas las migraciones anteriores (hasta la 11). Esta migración añade el campo del partido especial, actualiza el cálculo y carga Ávila–Getafe con fecha 3 de diciembre de 2026 a las 19:00, hora peninsular.
3. Sube/despliega el proyecto actualizado.

CAMBIOS INCLUIDOS
- “Partido especial” aparece como opción fija del menú desde antes del inicio hasta el final del encuentro. No se abre ninguna ventana automáticamente.
- El pronóstico siempre es un marcador exacto. Si acierta el marcador suma 3 puntos; si falla el marcador pero acierta el 1X2 derivado, suma 1; si falla el signo, 0.
- El desglose de puntos solo se abre al tocar los puntos de la clasificación combinada, con Liga, Champions y especiales.
- La jornada actual respeta el orden de jornadas: un aplazado de la J23 que se juegue antes no hace que la app salte de la J15 a la J23.
- El partido especial queda fuera de jornadas normales, historiales de equipos y cálculos del Pleno al 15.

El escudo del Getafe se toma del que ya está guardado en tu base de datos. Si el partido ya existiera con el mismo identificador, la migración lo deja intacto (ON CONFLICT DO NOTHING).
