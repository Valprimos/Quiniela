QUINIELA · PARTIDO ESPECIAL ÁVILA–GETAFE

CONTENIDO
Este ZIP contiene los archivos modificados para añadir el partido especial de Copa, el escudo del Real Ávila y la migración de base de datos. No incluye dependencias ni sustituye el proyecto entero.

CÓMO APLICARLO
1. Descomprime el ZIP en la carpeta raíz de tu proyecto y acepta combinar/reemplazar los archivos manteniendo sus carpetas.
2. En Supabase, abre SQL Editor y ejecuta supabase/migration-12-partidos-especiales.sql una sola vez. Debes tener aplicadas las migraciones anteriores (hasta la 11). Esta migración crea el campo del partido especial, actualiza el cálculo de puntos e inserta Ávila–Getafe con fecha 3 de diciembre de 2026 a las 19:00, hora peninsular.
3. Sube/despliega el proyecto actualizado.

QUÉ INCLUYE
- Ventana del partido especial al entrar mientras siga pendiente.
- 1 punto por pronóstico 1X2 o 3 por marcador exacto; son opciones excluyentes.
- Desglose de Liga, Champions y partidos especiales al pulsar los puntos de la clasificación.
- Contador de partidos especiales en el perfil y estadísticas separadas de las jornadas normales.
- Selección de la próxima jornada por fecha real de inicio, para partidos reprogramados.
- Exclusión del partido especial de jornadas, forma/historial de equipos, pleno al 15 y avisos ordinarios.

El escudo del Getafe se toma del que ya está guardado en tu base de datos. Si la fila del partido ya existiera con el mismo identificador, la migración la deja intacta (ON CONFLICT DO NOTHING).
