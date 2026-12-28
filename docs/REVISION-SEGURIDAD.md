# Revisión de seguridad de Atempo

Fecha de comprobación: 28 de diciembre de 2026.
Aplicación: https://atempo.turno-cafe.workers.dev/

## Alcance

Se revisó el código, las dependencias instaladas, los archivos rastreados y el historial de Git, y se ejecutaron las pruebas automatizadas. En producción se hicieron comprobaciones sin sesión y sin modificar datos de clientes. La lista de referencia se obtuvo de la descripción pública del video https://www.tiktok.com/@revolutia.ai/video/7709116855918677270; no se revisó su audio.

## Resultados

| Control | Implementación y comprobación |
| --- | --- |
| Autenticación | Acceso propio mediante Better Auth e invitaciones privadas de un solo uso. La API pública no acepta las cabeceras de identidad enviadas por el navegador. Las peticiones de prueba con identidad falsificada devolvieron 401. |
| Autorización | Consultas y modificaciones limitadas al negocio autenticado. Los dispositivos vinculados tienen permisos limitados; ARCSA y administración corresponden al dueño. Hay pruebas de aislamiento entre negocios y de rechazo a equipos vinculados en rutas administrativas. |
| Contraseñas | Better Auth gestiona el hash; no se guardan contraseñas en texto plano. Las pruebas comprueban que el valor guardado difiere de la contraseña y verifican el inicio de sesión. Longitud permitida: 12–128 caracteres. |
| Sesiones y cookies | Cookies HttpOnly, Secure, SameSite=Strict y ruta raíz. Los tokens de dispositivos se guardan como hash. Hay vencimiento, revocación y pruebas de rechazo de accesos revocados. |
| Secretos | La configuración privada permanece en el servidor. Los archivos .env, claves privadas y configuraciones locales se excluyen de Git. El escáner no encontró coincidencias con sus patrones de secretos en archivos rastreados ni en el historial. La clave pública VAPID del navegador es pública por diseño. |
| HTTPS | La aplicación respondió por HTTPS con Strict-Transport-Security. El servidor incluye redirección de HTTP a HTTPS; hay pruebas automatizadas de esa redirección. No se desactivó la validación de certificados. |
| Validación en servidor | Límites de tipos, longitudes, cantidades, estados, tamaños de solicitud y versiones. Los datos de negocio e identidad no se aceptan como autoridad desde el navegador. |
| Inyección SQL | Consultas con parámetros para datos variables. La prueba con una cadena SQL en el nombre conserva el dato y la tabla sigue disponible. |
| XSS | Los datos variables se insertan mediante nodos y textContent. La revisión no encontró los puntos DOM peligrosos definidos en el escáner. CSP restringe scripts a recursos del mismo origen y bloquea scripts en línea, objetos y contenido incrustado. |
| CSRF y CORS | Escrituras limitadas al origen de Atempo y comprobación de Sec-Fetch-Site. Las pruebas rechazan escrituras desde otro origen. La comprobación CORS en producción devolvió 403 y no autorizó el origen externo. |
| Cabeceras | CSP, HSTS, nosniff, X-Frame-Options: DENY y Referrer-Policy: no-referrer presentes en producción. Los recursos privados se sirven con no-store. |
| Abuso de formularios | Límites de frecuencia en acceso, canje de códigos y API. Invitaciones privadas; no hay registro público abierto. Las alertas manuales tienen espera de 30 segundos por pedido. |
| Archivos | Acceso autenticado y aislado por negocio, tipos y tamaños restringidos, comprobaciones básicas de firma del archivo y cuotas. Los adjuntos se descargan con attachment, sandbox y nosniff. Los adjuntos ARCSA son exclusivos del dueño. |
| Pagos | La aplicación registra importes manuales; no procesa pagos electrónicos. La validación de pagos y webhooks deberá implementarse en servidor si se añade una pasarela. |
| Dependencias | npm audit informó 0 vulnerabilidades conocidas en las dependencias instaladas. Las versiones están fijadas y existe package-lock.json. |
| Verificaciones continuas | GitHub Actions ejecuta pruebas, compilaciones, escaneo de seguridad e historial y npm audit. Dependabot revisa npm y acciones semanalmente. Las acciones están fijadas por hash y el flujo tiene permisos de lectura. |

## Evidencia

- `npm run check`: 131 pruebas aprobadas, 0 fallidas.
- `npm run security`: sin coincidencias con los patrones de secretos revisados ni operaciones DOM peligrosas definidas por el escáner.
- `npm audit --json`: 0 vulnerabilidades informativas, bajas, moderadas, altas o críticas.
- Producción: `/api/bootstrap`, `/api/orders`, `/api/customers` y `/api/arcsa` devolvieron 401 ante una petición anónima con cabeceras de identidad falsificadas.
- Producción: preflight de otro origen sobre `/api/orders` devolvió 403 sin Access-Control-Allow-Origin.
- Pruebas relevantes: `tests/security.test.js`, `tests/server.test.js`, `tests/cloudflare-auth.test.js`, `tests/owner-api.test.js`, `tests/devices.test.js`, `tests/arcsa-attachments.test.js`, `tests/arcsa-attachments-runtime.test.js`, `tests/supplier-invoices.test.js` y `tests/push.test.js`.

## Hallazgos y cambios de esta revisión

Las protecciones de la lista ya estaban implementadas. No se identificó en las comprobaciones ejecutadas un fallo que justificara modificar la aplicación. Se añadió este informe para dejar constancia del alcance, los resultados y las verificaciones pendientes.

## Límites y verificaciones pendientes

- Esta revisión no certifica ausencia de vulnerabilidades ni sustituye una prueba de penetración independiente. npm audit cubre los avisos publicados que conoce el registro; el escáner de secretos cubre patrones concretos.
- La comprobación de cabeceras y HTTPS no constituye una auditoría completa de TLS.
- Las pruebas de ataques se ejecutaron en bases de prueba aisladas. No se realizaron pruebas de carga, fuerza bruta o alteración de datos sobre el negocio real.
- La comprobación de firma de archivos no es un antivirus ni garantiza que un PDF o una imagen estén libres de contenido malicioso.
- Seguimiento del 28 de diciembre de 2026: se verificó una restauración local y en una base D1 temporal, incluida recuperación con Time Travel. Se corrigió la exportación de adjuntos para evitar instrucciones SQL demasiado grandes. Véase `RESPALDOS-Y-RECUPERACION.md`. MFA en GitHub se encontró desactivado al comprobarlo; la activación y confirmación de MFA de ambas cuentas siguen pendientes de su titular. Las reglas del firewall y permisos de las cuentas requieren revisión separada.
- El acceso de Patrick sigue siendo una incidencia separada: su autorización figura activa, pero falta el mensaje o la captura del equipo para determinar por qué perdió acceso local. No se atribuye a un ataque sin evidencia.
