# Turno Café · Panel del dueño

Aplicación web para administrar trabajos de tostaduría. Incluye acceso del dueño, datos del negocio, pedidos, estados, historial y exportación. El [sitio publicado](https://turno-cafe-tostaduria.vasquezjokasta11.chatgpt.site) conserva acceso privado para la cuenta autorizada.

## Funciones

- Identidad gestionada por el alojamiento; cada dueño trabaja con un negocio separado.
- Datos del negocio y datos que se utilizarán en los recibos.
- Pedidos con peso recibido, varios servicios, tueste, molienda, tipo de funda y gramos personalizados.
- Pendiente → listo para retirar → entregado. Historial, búsqueda, filtros y CSV.
- Base central D1 en publicación detrás de un contrato de almacenamiento intercambiable. Autorización por negocio y por función en todas las operaciones, validación en servidor, control de frecuencia por cuenta y equipo, idempotencia, versiones contra sobrescrituras y registro de auditoría.
- Integrantes del negocio con funciones: recepción, producción y pantalla. El dueño los invita por correo y puede cambiar su función o retirarles el acceso.
- Ejemplos temporales separados de los datos reales.
- Equipos: la API identifica cada equipo con `X-Device-Id` y el dueño puede desconectarlo. La interfaz todavía no envía ese identificador ni gestiona integrantes; la sincronización sin conexión, el emparejamiento y la impresión física corresponden a las siguientes etapas.

## Ejecutar localmente

Requiere Node.js 24. No hay dependencias de terceros que instalar.

```sh
git clone https://github.com/jokasta934/turnocafe.git
cd turnocafe
npm run dev
```

Abrir http://127.0.0.1:4178 y elegir **Entrar a la vista local**. Con `TC_STORE=memory npm run dev` la API usa el adaptador en memoria y los datos se pierden al detener el servidor. Es una sesión de prueba exclusiva del servidor local, no un inicio de sesión de producción. El servidor solo escucha en `127.0.0.1`, elimina los encabezados de identidad que envíe el cliente y utiliza una cookie local HttpOnly y SameSite=Strict. La base de prueba se guarda en `.local/owner.sqlite`, excluida de Git. Los datos locales y publicados están separados.

En el sitio, el acceso se realiza con la cuenta autorizada por el proveedor del alojamiento; no existe registro público ni contraseñas propias. El acceso de pago deberá habilitarse mediante una política de autorización; esta versión no procesa suscripciones ni cobros.

## Datos anteriores

Los pedidos del prototipo anterior permanecen en el almacenamiento del navegador. No se importan automáticamente al negocio central. Si existen registros anteriores legibles, Datos del negocio permite descargar su respaldo CSV. Los ejemplos nunca se envían al servidor.

## API y almacenamiento

`worker/api.js` define rutas con métodos explícitos; un método no previsto recibe 405 con `Allow`. El servidor toma el negocio y la función de la identidad autenticada, nunca del cuerpo de la solicitud.

| Ruta | Métodos | Funciones |
| --- | --- | --- |
| `/api/bootstrap` | GET | cualquier cuenta autenticada |
| `/api/business` | PUT, PATCH | dueño (o una cuenta sin negocio, para crearlo) |
| `/api/orders` | GET, POST | GET: todas; POST: dueño y recepción |
| `/api/orders/:id` | PUT (`Idempotency-Key` opcional) | editar: dueño y recepción; marcar listo: también producción; entregar: dueño y recepción |
| `/api/members`, `/api/members/:id` | GET, POST / PUT, DELETE | dueño |
| `/api/devices`, `/api/devices/:id` | GET / DELETE | dueño |
| `/api/audit` | GET | dueño |

El acceso a datos pasa por el contrato de `worker/store.js`. `worker/d1-store.js` lo implementa sobre D1 y `worker/memory-store.js` en memoria. `tests/store.test.js` ejecuta las mismas pruebas de contrato contra ambos; un adaptador nuevo, por ejemplo Postgres o KV, debe implementar los mismos métodos y agregarse a esa lista. El Worker usa `env.STORE` si se inyecta un adaptador y, si no, `env.DB` con D1.

`ALLOWED_ORIGINS` es una variable opcional del entorno del servidor: una lista de orígenes HTTPS separados por comas que pueden llamar a la API desde otro sitio. Sin ella, la API solo atiende al mismo sitio.

## Base de datos y publicación

`drizzle/0000_owner_dashboard.sql` contiene la migración inicial y `drizzle/0001_workers_devices_audit.sql` agrega integrantes, equipos, auditoría, la huella de idempotencia de los pedidos y el registro de claves de edición (`tc_order_ops`). El alojamiento aplica las migraciones y conecta el binding lógico D1 `DB`. La configuración local del sitio se conserva fuera del repositorio público. Para un despliegue propio debe configurarse un proveedor que verifique la identidad del dueño antes de confiar en los encabezados de identidad; no exponer el Worker detrás de un proxy que acepte dichos encabezados del visitante.

`npm run build` genera `dist/server/index.js`, un Worker autónomo con los recursos y la API. El resultado generado y los datos locales no se incluyen en Git. Las migraciones locales del journal se aplican una sola vez y en orden al iniciar la base de prueba.

## Verificar

```sh
npm run check
npm run security
npm run build
npm audit --audit-level=low
```

Las pruebas incluyen el contrato de almacenamiento en D1 y memoria, separación entre negocios, permisos por función, rechazo de solicitudes sin sesión, CSRF, CORS, rutas y métodos, límites de cuerpo y frecuencia por cuenta y equipo, validación, reintentos, versiones, estados, desconexión de equipos y auditoría sin datos sensibles. Consulta [SECURITY.md](SECURITY.md) para el alcance y los límites.
