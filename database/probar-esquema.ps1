# Prueba que database/00_esquema_completo.sql levante la base desde cero.
# Crea una base temporal, instala el esquema, cuenta los objetos y la borra.
# La contrasena se escribe solo en esta ventana y no se guarda en ningun lado.

$ErrorActionPreference = 'Stop'
$psqlPath = 'C:\Program Files\PostgreSQL\18\bin\psql.exe'
$esquema  = Join-Path $PSScriptRoot '00_esquema_completo.sql'
if (-not (Test-Path $esquema)) {
    $esquema = 'C:\Users\HP I3 DOCEAVA\OneDrive - UCB\SISINFO\CodeArreglaloYa\database\00_esquema_completo.sql'
}

$clave = Read-Host -Prompt 'Contrasena del usuario postgres' -AsSecureString
$env:PGPASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringAuto(
    [Runtime.InteropServices.Marshal]::SecureStringToBSTR($clave))

$base = 'prueba_esquema_tmp'
try {
    Write-Host "`n[1/4] Creando la base temporal $base..." -ForegroundColor Cyan
    & $psqlPath -h 127.0.0.1 -p 5432 -U postgres -d postgres -v ON_ERROR_STOP=1 -q `
        -c "DROP DATABASE IF EXISTS $base;" -c "CREATE DATABASE $base;"

    Write-Host "[2/4] Instalando el esquema completo..." -ForegroundColor Cyan
    & $psqlPath -h 127.0.0.1 -p 5432 -U postgres -d $base -v ON_ERROR_STOP=1 -q -f $esquema
    if ($LASTEXITCODE -ne 0) { throw "psql devolvio $LASTEXITCODE al instalar el esquema" }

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
  (SELECT count(*) FROM arreglalo.usuario) AS filas_en_usuario;
"@

    Write-Host "`nEsperado: 69 tablas, 7 vistas, 38 funciones, 120 claves foraneas y 0 filas." -ForegroundColor Yellow
    Write-Host "Si los numeros coinciden, el esquema levanta una base vacia correctamente." -ForegroundColor Green
}
finally {
    Write-Host "`n[4/4] Borrando la base temporal..." -ForegroundColor Cyan
    & $psqlPath -h 127.0.0.1 -p 5432 -U postgres -d postgres -q -c "DROP DATABASE IF EXISTS $base;" 2>$null
    $env:PGPASSWORD = $null
    Write-Host "Listo. No quedo nada en el servidor." -ForegroundColor Green
}
