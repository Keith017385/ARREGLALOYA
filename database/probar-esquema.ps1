# Prueba que el SQL del repositorio levante la base desde cero.
# Crea una base temporal, instala los seis archivos en el mismo orden que
# backend/scripts/migrar.cjs, cuenta lo que quedo y la borra.
# La contrasena se escribe solo en esta ventana y no se guarda en ningun lado.

$ErrorActionPreference = 'Stop'
$psqlPath = 'C:\Program Files\PostgreSQL\18\bin\psql.exe'
$carpeta  = $PSScriptRoot
if (-not (Test-Path (Join-Path $carpeta '00_esquema_completo.sql'))) {
    $carpeta = 'C:\Users\HP I3 DOCEAVA\OneDrive - UCB\SISINFO\CodeArreglaloYa\database'
}

# El mismo orden que migrar.cjs. Cambiar aqui obliga a cambiarlo alli.
$archivos = @(
    '00_esquema_completo.sql',
    '09_documento_desembolso.sql',
    '10_historial_perfil.sql',
    '12_sesion_http.sql',
    '25_cuenta_transferencia_y_foto_perfil.sql',
    '30_catalogo_oficios.sql',
    '31_descuento_fidelidad.sql'
)

$clave = Read-Host -Prompt 'Contrasena del usuario postgres' -AsSecureString
$env:PGPASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringAuto(
    [Runtime.InteropServices.Marshal]::SecureStringToBSTR($clave))

$base = 'prueba_esquema_tmp'
try {
    Write-Host "`n[1/4] Creando la base temporal $base..." -ForegroundColor Cyan
    & $psqlPath -h 127.0.0.1 -p 5432 -U postgres -d postgres -v ON_ERROR_STOP=1 -q `
        -c "DROP DATABASE IF EXISTS $base;" -c "CREATE DATABASE $base;"

    Write-Host "[2/4] Instalando los $($archivos.Count) archivos en orden:" -ForegroundColor Cyan
    foreach ($archivo in $archivos) {
        $ruta = Join-Path $carpeta $archivo
        if (-not (Test-Path $ruta)) { throw "Falta el archivo $archivo" }
        Write-Host "      $archivo" -NoNewline
        & $psqlPath -h 127.0.0.1 -p 5432 -U postgres -d $base -v ON_ERROR_STOP=1 -q -f $ruta
        if ($LASTEXITCODE -ne 0) { throw "psql devolvio $LASTEXITCODE en $archivo" }
        Write-Host "  ok" -ForegroundColor Green
    }

    Write-Host "[3/4] Contando lo que se creo:" -ForegroundColor Cyan
    & $psqlPath -h 127.0.0.1 -p 5432 -U postgres -d $base -c @"
SELECT
  (SELECT count(*) FROM information_schema.tables
     WHERE table_schema='arreglalo' AND table_type='BASE TABLE') AS tablas,
  (SELECT count(*) FROM information_schema.views
     WHERE table_schema='arreglalo') AS vistas,
  (SELECT count(*) FROM information_schema.routines
     WHERE routine_schema='arreglalo') AS funciones,
  (SELECT count(*) FROM pg_constraint c
     JOIN pg_namespace n ON n.oid=c.connamespace
     WHERE n.nspname='arreglalo' AND c.contype='f') AS claves_foraneas,
  (SELECT count(*) FROM pg_constraint c
     JOIN pg_namespace n ON n.oid=c.connamespace
     WHERE n.nspname='arreglalo' AND c.contype='c') AS restricciones_check,
  (SELECT count(*) FROM arreglalo.categoria) AS oficios,
  (SELECT count(*) FROM arreglalo.usuario) AS filas_en_usuario;
"@

    Write-Host "`nEsperado: 76 tablas, 8 vistas, 40 funciones, 133 claves foraneas," -ForegroundColor Yellow
    Write-Host "107 restricciones CHECK, 4 oficios y 0 usuarios." -ForegroundColor Yellow
    Write-Host "Si los numeros coinciden, el SQL del repositorio levanta la base entera." -ForegroundColor Green
    Write-Host "Los 4 oficios son el catalogo; que usuario este vacio es correcto:" -ForegroundColor Green
    Write-Host "el repositorio no lleva datos de personas." -ForegroundColor Green
}
finally {
    Write-Host "`n[4/4] Borrando la base temporal..." -ForegroundColor Cyan
    & $psqlPath -h 127.0.0.1 -p 5432 -U postgres -d postgres -q -c "DROP DATABASE IF EXISTS $base;" 2>$null
    $env:PGPASSWORD = $null
    Write-Host "Listo. No quedo nada en el servidor." -ForegroundColor Green
}
