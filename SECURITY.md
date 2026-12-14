# Seguridad del panel del dueño

## Identidad y autorización

La publicación permanece privada. El proveedor de alojamiento verifica la identidad y entrega los encabezados de usuario al Worker. La API exige identificador y correo autenticados; un token de acceso de servicio sin identidad de usuario no permite consultar ni escribir pedidos. No hay contraseñas propias ni registro público.

Cada consulta y actualización usa el negocio asociado al identificador autenticado, nunca un negocio indicado por el navegador. La base vincula un negocio por dueño. Autorizar un comprador en el proveedor de acceso debe hacerse después de verificar que tiene derecho al servicio; este panel no implementa cobros ni suscripciones. No abrir la aplicación a usuarios anónimos ni confiar en encabezados enviados directamente por visitantes en un alojamiento distinto.

## Escrituras y datos

- Consultas SQL parametrizadas y migraciones schema-only. Ninguna petición crea o altera tablas.
- Validación de servicios, peso, gramajes, fechas, tamaño y tipos en servidor. JSON limitado a 16 KB por escritura y 2000 pedidos por negocio en esta etapa.
- Escrituras con JSON, Origin del mismo sitio y comprobación Sec-Fetch-Site; no se habilita CORS para otros sitios.
- Límite persistente de 180 solicitudes por minuto y dueño, incluyendo consultas. Respuestas 429 con Retry-After. La protección perimetral del proveedor sigue siendo necesaria ante ataques de red.
- Identificadores de operación evitan duplicados; el número de pedido lo asigna el servidor en una transacción. Versiones impiden que dos equipos sobrescriban un pedido sin advertirlo.
- Pedidos reales en D1, sin guardado automático de pedidos nuevos en localStorage. Los registros anteriores se conservan para exportarlos; no se importan sin intervención del dueño.

## Navegador y transporte

Los datos variables se convierten en nodos de texto. La CSP permite scripts, estilos y llamadas API solo del mismo sitio; bloquea código en línea, evaluación dinámica, objetos incrustados y envíos HTML. El servidor añade CSP, frame-ancestors, X-Frame-Options, HSTS, nosniff, Permissions-Policy, no-referrer y no-store también a respuestas de error. HTTPS obligatorio fuera de loopback. Solo se sirven archivos explícitos, no archivos de entorno ni configuración privada.

La aplicación no crea cookies de producción: las sesiones y sus cookies son responsabilidad del proveedor de identidad. Si se incorporan contraseñas propias deberá emplearse un proveedor adecuado o hash adaptativo con sal, como Argon2id, con sesiones verificadas, revocables y protegidas en servidor. No almacenar claves de API ni tokens de sesión en el cliente.

## Vista local

El servidor de desarrollo está limitado a 127.0.0.1. El botón de acceso local existe solo en ese servidor, usa un token aleatorio en memoria y una cookie HttpOnly/SameSite=Strict sobre loopback. Los encabezados de identidad recibidos se eliminan antes de asignar el usuario local. El Worker publicado no contiene esa ruta de acceso. No exponer este servidor de desarrollo a internet. SQLite local persiste en `.local/`, fuera de Git.

## Comprobaciones

No se usan paquetes de aplicación de terceros. CI utiliza Node.js 24, acciones fijadas por SHA y permisos de lectura. Ejecuta pruebas, auditoría de dependencias, revisión de operaciones DOM y patrones de secretos conocidos en archivos e historial. Dependabot propone actualizaciones de acciones y paquetes. El scanner no detecta todos los formatos posibles y las pruebas no certifican ausencia total de vulnerabilidades.

Mantener copias y una política de recuperación del negocio antes de un uso de producción. La prueba actual no implementa restauración administrativa, retención configurable, auditoría de acciones completa, emparejamiento de equipos ni impresión. El dictado puede usar el servicio de voz del navegador y requiere permiso del usuario.
