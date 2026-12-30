# Arquitectura

[English](../ARCHITECTURE.md)

## Componentes

| Ruta | Responsabilidad |
| --- | --- |
| `dist/app.js` | Interfaz y flujos de pedidos, directorios, dispositivos y ARCSA. |
| `dist/domain.js` | Validación y representación de pedidos, recibos y exportación. |
| `dist/arcsa.js`, `dist/suppliers.js`, `dist/customers.js` | Reglas y estructuras de los módulos de negocio. |
| `dist/notifications.js`, `dist/sw.js` | Permisos, registro del dispositivo y presentación de avisos. |
| `dist/updates.js` | Detección de versiones y actualización cuando la interfaz puede recargarse. |
| `worker/cloudflare.js` | Entrada de producción, comprobación de sesión y tareas de entrega. |
| `worker/api.js` | Rutas de negocio, validación, autorización y operaciones en D1. |
| `worker/auth.js`, `worker/access.js`, `worker/devices.js` | Acceso del dueño, invitaciones y dispositivos vinculados. |
| `worker/push.js` | Envío de notificaciones, colas, reintentos y validación de destinatarios. |
| `lib/arcsa-pdf.js` | Exportación de fichas individuales y documento general. |
| `scripts/` | Compilación, desarrollo local, verificaciones y recuperación. |

## Datos y permisos

Cada operación se vincula al negocio resuelto por el servidor. Un identificador enviado por el navegador no concede acceso a otro negocio. La autorización de dispositivos corresponde a un registro revocable con vencimiento; el navegador recibe el token en una cookie protegida y el servidor guarda su hash.

La cuenta del dueño administra el negocio, sus equipos y ARCSA. Los equipos vinculados operan pedidos, historial y directorios permitidos, sin recibir acceso administrativo.

## Escritura de pedidos

El servidor valida el formulario, asigna números e impide duplicados mediante identificadores de operación. Las ediciones utilizan una versión; una edición antigua se rechaza para evitar sobrescribir cambios recientes.

Los pedidos mantienen una copia de sus especificaciones e importes manuales. Clientes y proveedores tienen directorios y códigos diferenciados. Los pedidos de proveedores se presentan separados de los pedidos de clientes.

## Sincronización y avisos

Las pantallas consultan la misma base cada dos segundos cuando la interfaz puede sincronizar. Ante problemas de conexión, se reintenta con una espera progresiva. En pestañas del mismo navegador, BroadcastChannel solicita una consulta inmediata; no transporta la base de clientes.

Web Push es un flujo separado: los eventos generan entregas persistidas, se intenta el envío en segundo plano y una tarea programada recupera pendientes. La aceptación por un proveedor de push no confirma que el sistema operativo haya mostrado el aviso.

## Archivos y PDF

Los adjuntos se guardan con metadatos y bloques binarios limitados por tamaño y negocio. La descarga exige autorización. Los PDF de formularios se generan en el navegador con fuentes integradas. Los adjuntos originales se descargan por separado; no se fusionan automáticamente con las fichas generadas.

La exportación SQL puede expandir los bloques binarios a instrucciones demasiado grandes para D1. La herramienta de respaldos prepara una copia compatible dividiendo esos bloques y verifica que los archivos reconstruidos conserven su contenido.

## Decisiones y límites

La interfaz usa JavaScript y DOM nativo, sin un framework de componentes. La estructura actual concentra parte de la interfaz y de la API en archivos grandes; dividirlos en módulos más pequeños es una mejora de mantenimiento posible, que debe conservar las pruebas y contratos existentes.

La PWA facilita instalar el acceso en equipos compatibles, pero los registros requieren conexión. No se utiliza una copia local de datos de producción para operar sin internet.
