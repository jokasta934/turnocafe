# Instalación y desarrollo

[English](../INSTALLATION.md)

## Entorno local

Instalar Node.js 24 y Python 3. Python se usa para preparar y probar los respaldos; la aplicación y la API usan JavaScript.

```sh
npm ci
npm run dev
```

Abrir http://127.0.0.1:4178 y elegir **Entrar a la vista local**. Completar los datos de un negocio ficticio. El servidor solo escucha en `127.0.0.1` y utiliza una sesión de desarrollo independiente.

- `.local/owner.sqlite`: base local, excluida de Git.
- `npm run build`: genera el servidor con recursos y API para el entorno local.
- `npm run build:cloudflare`: genera además la entrada de publicación con autenticación propia.
- `npm run check`: comprobaciones de sintaxis y pruebas.
- `npm run security`: revisión de patrones de secretos, archivos sensibles, operaciones DOM y dependencias fijadas.

No exponer el servidor de desarrollo a internet ni utilizarlo como servidor de producción.

## Publicación propia en Cloudflare

La configuración del repositorio es un ejemplo; no concede acceso a la instancia publicada de Atempo.

1. Crear una base D1 y configurar una copia privada de `wrangler.example.jsonc` como `wrangler.local.json`, con la cuenta, dominio y binding `DB` correspondientes.
2. Aplicar las migraciones de `drizzle/` en orden sobre la base nueva. La herramienta local aplica esa secuencia automáticamente al preparar sus propias bases de prueba.
3. Configurar en Cloudflare los secretos de autenticación, activación de dueños y notificaciones; nunca escribir sus valores en fuentes o archivos rastreados.
4. Ejecutar las pruebas y compilar para Cloudflare.
5. Publicar con la configuración privada:

```sh
npm run check
npm run build:cloudflare
npx wrangler deploy --config wrangler.local.json
```

Variables y secretos que utiliza la entrada de producción:

| Nombre | Uso |
| --- | --- |
| `APP_ORIGIN` | Origen HTTPS de la aplicación. |
| `DB` | Binding de Cloudflare D1. |
| `BETTER_AUTH_SECRET` | Configuración privada de autenticación. |
| `ATEMPO_ACTIVATIONS` | Invitaciones privadas, con hash del token, vencimiento y negocio autorizado. |
| `VAPID_PUBLIC_KEY` | Clave pública de Web Push. |
| `VAPID_PRIVATE_KEY` | Clave privada de Web Push. |
| `VAPID_SUBJECT` | Identificación HTTPS del servicio de avisos. |

La entrada publicada es `worker/cloudflare.js`. Comprueba las sesiones y elimina cabeceras de identidad suministradas por visitantes antes de delegar en la API. La entrada local no sustituye esta comprobación.

## Migraciones existentes

Antes de modificar una base que ya tiene datos, comprobar su esquema y su registro de migraciones y crear un respaldo verificable. Las migraciones se incorporaron por etapas; el archivo `drizzle/meta/_journal.json` conserva metadatos históricos parciales. No asumir que ese archivo representa por sí solo todas las migraciones aplicadas ni reaplicar archivos SQL a ciegas.

## Pruebas de dispositivos

La prueba física de impresión y la recepción de notificaciones deben hacerse en los equipos reales. Usa una cuenta o negocio de prueba y suscripciones propias. No publiques claves, cookies, invitaciones o datos de clientes para que otras personas prueben la aplicación.
