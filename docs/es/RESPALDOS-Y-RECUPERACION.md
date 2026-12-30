# Respaldos y recuperación de Atempo

[English](../BACKUP-AND-RECOVERY.md)

## Prueba ejecutada el 28 de diciembre de 2026

- Se exportó la base D1 real a una carpeta privada dentro de `.local/backups/`, excluida de Git y con permisos restringidos.
- Se restauró el SQL en una base SQLite nueva: 32 tablas, integridad correcta y sin referencias de claves foráneas rotas.
- La API real pudo leer negocio, pedidos, clientes, proveedores y ARCSA desde la copia restaurada. Los contadores generados por la prueba se revirtieron dentro de esa copia.
- Se comprobaron los bloques y tamaños de los dos archivos adjuntos. Se guardaron huellas SHA-256 en un manifiesto privado.
- Los conteos de las 32 tablas del respaldo coincidieron con los de la base real en la comparación de solo lectura.
- Se importó el respaldo compatible en una base D1 temporal, sin vincularla a la aplicación. Los conteos de las 32 tablas coincidieron con los del respaldo compatible.
- En esa base temporal se creó un dato de prueba, se tomó un bookmark, se cambió el dato y se restauró con Time Travel. Se recuperó el valor anterior y se conservaron los conteos esperados.
- La base temporal se eliminó al finalizar. La base de producción no se restauró ni modificó durante la prueba.

## Problema encontrado y corrección

La exportación original de D1 guardaba bloques de adjuntos grandes como literales SQL hexadecimales. Al intentar importarlos en D1, algunas instrucciones superaban su límite y devolvían `SQLITE_TOOBIG`. La misma exportación sí podía restaurarse en SQLite local.

`scripts/prepare-d1-backup.py` prepara una copia importable: divide únicamente los bloques de adjuntos en partes de hasta 32 KiB y renumera sus posiciones. No cambia el respaldo original. La comparación de las huellas y tamaños confirmó que los archivos reconstruidos conservan exactamente los mismos bytes. Esta copia compatible se importó y recuperó correctamente en D1.

## Crear y comprobar un respaldo

Desde la raíz del proyecto, con Wrangler autenticado en la cuenta autorizada:

```sh
umask 077
ATEMPO_BACKUP_DIR=".local/backups/$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$ATEMPO_BACKUP_DIR"
npx wrangler d1 export atempo --remote --config wrangler.local.json --output "$ATEMPO_BACKUP_DIR/atempo.sql" > "$ATEMPO_BACKUP_DIR/export.log" 2>&1
node scripts/verify-backup.mjs "$ATEMPO_BACKUP_DIR/atempo.sql" "$ATEMPO_BACKUP_DIR/restored.sqlite"
python3 scripts/prepare-d1-backup.py "$ATEMPO_BACKUP_DIR/atempo.sql" "$ATEMPO_BACKUP_DIR/restored.sqlite" "$ATEMPO_BACKUP_DIR/atempo-d1.sql"
node scripts/verify-backup.mjs "$ATEMPO_BACKUP_DIR/atempo-d1.sql" "$ATEMPO_BACKUP_DIR/compatible.sqlite"
```

Cada verificación escribe un archivo `.verification.json` privado junto a la base restaurada. Los destinos deben ser nuevos: las herramientas rechazan sobrescribir archivos existentes o escribir fuera de `.local/`.

El respaldo contiene datos personales, adjuntos y registros de autenticación. No debe subirse a Git, compartirse en el chat ni colocarse en el directorio público de la aplicación. El registro de exportación puede incluir un enlace de descarga temporal; también debe mantenerse privado. Los permisos locales restringidos no equivalen a cifrado: para una copia externa adicional, se debe usar un destino privado con cifrado y control de acceso.

## Recuperación en Cloudflare

D1 tiene recuperación mediante Time Travel. Su ventana depende del plan; confirmar la ventana disponible en la cuenta antes de elegir un punto de recuperación.

Para ensayos, crear una base D1 temporal con configuración separada. Importar `atempo-d1.sql` únicamente en esa base y comparar conteos, archivos y lecturas. La prueba realizada utilizó esta separación y eliminó la base temporal al concluir.

Antes de recuperar producción por un incidente real:

1. Identificar el incidente y el punto de recuperación necesario.
2. Coordinar la pausa de escrituras y obtener un respaldo del estado actual.
3. Restaurar primero en un entorno separado y verificar los resultados.
4. Elegir entre recuperar un bookmark de Time Travel o importar una copia verificada. Restaurar a un punto anterior puede descartar cambios posteriores.
5. Ejecutar la recuperación de producción solamente con autorización específica del dueño y verificar accesos, pedidos, clientes, adjuntos y notificaciones.

Esta prueba no creó una exportación programada ni un respaldo externo adicional. Las copias automáticas de Time Travel siguen sujetas a la retención del plan de Cloudflare.

Referencia: https://developers.cloudflare.com/d1/reference/time-travel/
