-- Solo lectura. Ejecutar con la misma conexión y el mismo rol que NestJS.
WITH esquema AS (
  SELECT to_regclass('arreglalo.historial_declaracion_anticipo') AS historial
)
SELECT current_database() AS base,
       historial IS NOT NULL AS existe_historial,
       coalesce(has_table_privilege(historial, 'SELECT'), false) AS puede_leer_historial,
       coalesce(has_table_privilege(historial, 'INSERT'), false) AS puede_registrar_historial,
       (SELECT count(*) = 2
          FROM information_schema.columns
         WHERE table_schema = 'arreglalo'
           AND table_name = 'declaracion_anticipo'
           AND column_name IN ('referencia', 'fecha_transferencia')
           AND is_nullable = 'YES') AS admite_comprobante_sin_referencia_ni_fecha
  FROM esquema;
