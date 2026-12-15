-- Catalogo de oficios de ArreglaloYA.
--
-- Sin estas filas la tabla arreglalo.categoria queda vacia: el trabajador no
-- puede declarar su oficio y el cliente no tiene nada que elegir, porque la
-- aplicacion solo lee este catalogo y no tiene pantalla para crearlo.
--
-- Es idempotente: se puede ejecutar en cada despliegue sin duplicar nada.
BEGIN;
INSERT INTO arreglalo.categoria(codigo, nombre)
VALUES ('albanileria','Albañilería'),
       ('electricidad','Electricidad'),
       ('plomeria','Plomería'),
       ('tecnicos','Técnicos y reparación de electrodomésticos')
ON CONFLICT (codigo) DO NOTHING;
COMMIT;
