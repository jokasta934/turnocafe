# Demo pública de Atempo

[English](../DEMO.md)

La demostración está pensada para compartir el producto con personas que todavía no tienen una cuenta. Usa clientes, establecimientos, pedidos y fichas de ARCSA ficticios.

## Lo que se puede probar

- Registrar y editar pedidos de clientes y establecimientos.
- Marcar trabajos listos, confirmar entregas y consultar el historial.
- Buscar y crear clientes y proveedores con códigos propios.
- Revisar recibos, preparar su impresión y exportar los datos de prueba.
- Completar fichas de ARCSA y descargar PDF individuales o el documento general.
- Explorar la vista de producción y cambiar entre español e inglés.
- Simular recordatorios y consultar equipos ficticios con códigos de ejemplo.

Los cambios se guardan en `sessionStorage` de esa pestaña. Sobreviven a una recarga o un cambio de idioma; otro visitante tiene su propio estado. **Reiniciar demo** genera nuevamente los ejemplos.

Las importaciones, las cargas de archivos, el micrófono y las notificaciones reales no se ejecutan en esta publicación. Los códigos de muestra no autorizan dispositivos. Usar solamente datos de prueba.

## Separación respecto al negocio

La demo se publica como un Worker distinto, sin enlaces a D1, cuentas, secretos de acceso ni tareas de notificaciones. Su servidor sirve archivos estáticos y rechaza todas las rutas `/api/*`, incluso si recibe cookies o cabeceras de identidad. El adaptador del navegador resuelve los formularios usando exclusivamente su estado ficticio.

El dominio distinto también separa las cookies y el almacenamiento del navegador. La cuenta del dueño y la publicación del negocio siguen requiriendo autorización. Abrir `?demo=1` en el sitio privado no habilita el modo público.

## Desarrollo y publicación

```sh
npm run check
npm run build:demo
```

La compilación se escribe en `.cloudflare-demo/`, fuera de Git. El punto de entrada es `worker/demo.js`; la frontera estática está en `worker/demo-handler.js` y los ejemplos y operaciones locales en `dist/public-demo.js`.

Crear una configuración privada de Wrangler para un Worker independiente, con `main` apuntando al archivo compilado. **No añadir bindings de base de datos, secretos, cron ni rutas del negocio** a esa configuración. Publicar con `wrangler deploy --config <configuración-demo>`.

Las pruebas verifican que el servidor nunca lea bindings, que cada visitante conserve datos independientes, que los formularios validen sus entradas y que el estado pueda reiniciarse. La revisión de navegador comprueba además el recorrido completo sin solicitudes a la API del negocio.
