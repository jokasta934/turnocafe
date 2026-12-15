# Seguridad del panel del dueño

## Identidad y autorización

La publicación permanece privada. El proveedor de alojamiento verifica la identidad y entrega los encabezados de usuario al Worker. La API exige identificador y correo autenticados; un token de acceso de servicio sin identidad de usuario no permite consultar ni escribir pedidos. No hay contraseñas propias ni registro público.

Cada consulta y actualización usa el negocio asociado al identificador autenticado, nunca un negocio indicado por el navegador. La base vincula un negocio por dueño.

Cada operación comprueba la función de la cuenta: dueño, recepción, producción o pantalla. Solo el dueño gestiona el negocio, los integrantes, los equipos y la auditoría. Producción solo puede marcar un pedido como listo, sin editar sus datos, y pantalla solo puede consultar. El dueño invita a un integrante por su correo; la invitación queda vinculada a la primera cuenta autenticada con ese correo. Por eso el proveedor de identidad debe verificar los correos. En esta etapa cada correo pertenece a un solo negocio, y si una cuenta es dueña de un negocio, esa función tiene prioridad. Autorizar un comprador en el proveedor de acceso debe hacerse después de verificar que tiene derecho al servicio; este panel no implementa cobros ni suscripciones. No abrir la aplicación a usuarios anónimos ni confiar en encabezados enviados directamente por visitantes en un alojamiento distinto.

## Escrituras y datos

- Consultas SQL parametrizadas y migraciones schema-only. Ninguna petición crea o altera tablas.
- Validación de servicios, peso, gramajes, fechas, tamaño y tipos en servidor. JSON limitado a 16 KB por escritura y 2000 pedidos por negocio en esta etapa.
- Escrituras con JSON, Origin del mismo sitio y comprobación Sec-Fetch-Site. CORS cerrado por defecto: solo los orígenes HTTPS de `ALLOWED_ORIGINS` (variable del servidor) reciben `Access-Control-Allow-Origin`, sin `Allow-Credentials`. Cualquier otro origen recibe 403 en las escrituras y en las solicitudes de verificación previa.
- Rutas con métodos explícitos: un método no previsto recibe 405 con `Allow` y una ruta desconocida, 404.
- Límite persistente de 180 solicitudes por minuto y cuenta, incluyendo consultas, y de 120 por minuto para cada equipo de esa cuenta. Respuestas 429 con Retry-After. La protección perimetral del proveedor sigue siendo necesaria ante ataques de red.
- Identificadores de operación evitan duplicados. El servidor guarda una huella SHA-256 de los datos validados: un reintento con los mismos datos devuelve el pedido existente y uno con datos distintos recibe 409. El número de pedido lo asigna el servidor en una transacción. Versiones impiden que dos equipos sobrescriban un pedido sin advertirlo. Las ediciones aceptan un `Idempotency-Key` opcional: el servidor lo registra junto con el cambio (`tc_order_ops`), de modo que un reintento con la misma clave y datos devuelve el pedido actual en lugar de 409, y reutilizar la clave con otros datos recibe 409 `idempotency_conflict`. Un conflicto de versión responde 409 `version_conflict` con la versión vigente del pedido.
- El acceso a datos pasa por un contrato de almacenamiento (`worker/store.js`) con adaptadores para D1 y memoria y pruebas de contrato comunes. Un adaptador futuro debe mantener el alcance por negocio, la asignación atómica de números, la idempotencia, las versiones y escribir la auditoría junto con el cambio. El adaptador en memoria es solo para pruebas y desarrollo local; el Worker publicado no lo incluye.
- Equipos: `X-Device-Id` identifica el equipo para el control de frecuencia, la auditoría y la desconexión por parte del dueño, con un máximo de 200 equipos por negocio. Es un identificador elegido por el cliente, no una credencial: la autorización sigue dependiendo de la cuenta autenticada.
- Auditoría: cada cambio de negocio, pedido, integrante o equipo registra quién lo hizo (identificador y función), desde qué equipo, la acción, el registro afectado y la hora. No guarda datos del pedido, nombres de clientes, correos ni direcciones IP. Solo el dueño la consulta (los 200 eventos más recientes).
- Las claves y secretos solo se leen del entorno del servidor; esta etapa no necesita ninguno y no se envían al cliente.
- Pedidos reales en D1, sin guardado automático de pedidos nuevos en localStorage. Los registros anteriores se conservan para exportarlos; no se importan sin intervención del dueño.

## Navegador y transporte

Los datos variables se convierten en nodos de texto. La CSP permite scripts, estilos y llamadas API solo del mismo sitio; bloquea código en línea, evaluación dinámica, objetos incrustados y envíos HTML. El servidor añade CSP, frame-ancestors, X-Frame-Options, HSTS, nosniff, Permissions-Policy, no-referrer y no-store también a respuestas de error. HTTPS obligatorio fuera de loopback. Solo se sirven archivos explícitos, no archivos de entorno ni configuración privada.

La aplicación no crea cookies de producción: las sesiones y sus cookies son responsabilidad del proveedor de identidad. Si se incorporan contraseñas propias deberá emplearse un proveedor adecuado o hash adaptativo con sal, como Argon2id, con sesiones verificadas, revocables y protegidas en servidor. No almacenar claves de API ni tokens de sesión en el cliente.

## Vista local

El servidor de desarrollo está limitado a 127.0.0.1. El botón de acceso local existe solo en ese servidor, usa un token aleatorio en memoria y una cookie HttpOnly/SameSite=Strict sobre loopback. Los encabezados de identidad recibidos se eliminan antes de asignar el usuario local. El Worker publicado no contiene esa ruta de acceso. No exponer este servidor de desarrollo a internet. SQLite local persiste en `.local/`, fuera de Git.

## Comprobaciones

No se usan paquetes de aplicación de terceros. CI utiliza Node.js 24, acciones fijadas por SHA y permisos de lectura. Ejecuta pruebas, auditoría de dependencias, revisión de operaciones DOM y patrones de secretos conocidos en archivos e historial. Dependabot propone actualizaciones de acciones y paquetes. El scanner no detecta todos los formatos posibles y las pruebas no certifican ausencia total de vulnerabilidades.

Mantener copias y una política de recuperación del negocio antes de un uso de producción. La prueba actual no implementa restauración administrativa, retención configurable de la auditoría, emparejamiento de equipos con credenciales propias, limpieza periódica de las claves de edición registradas, la cola sin conexión del cliente ni impresión. El dictado puede usar el servicio de voz del navegador y requiere permiso del usuario.
