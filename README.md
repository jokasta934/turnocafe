# Turno Café · Panel del dueño

Aplicación web para administrar trabajos de tostaduría. Incluye acceso del dueño, datos del negocio, pedidos, estados, historial y exportación. El [sitio publicado](https://turno-cafe-tostaduria.vasquezjokasta11.chatgpt.site) conserva acceso privado para la cuenta autorizada.

## Funciones

- Identidad gestionada por el alojamiento; cada dueño trabaja con un negocio separado.
- Datos del negocio y datos que se utilizarán en los recibos.
- Pedidos con peso recibido, varios servicios, tueste, molienda, tipo de funda y gramos personalizados.
- Pendiente → listo para retirar → entregado. Historial, búsqueda, filtros y CSV.
- Base central D1 en publicación. Autorización por negocio en todas las operaciones, validación en servidor, control de frecuencia, idempotencia y versiones contra sobrescrituras.
- Ejemplos temporales separados de los datos reales.
- Equipos: la interfaz explica los puntos de recepción, fábrica y televisor. Su vinculación y la impresión física corresponden a la siguiente etapa.

## Ejecutar localmente

Requiere Node.js 24. No hay dependencias de terceros que instalar.

```sh
git clone https://github.com/jokasta934/turnocafe.git
cd turnocafe
npm run dev
```

Abrir http://127.0.0.1:4178 y elegir **Entrar a la vista local**. Es una sesión de prueba exclusiva del servidor local, no un inicio de sesión de producción. El servidor solo escucha en `127.0.0.1`, elimina los encabezados de identidad que envíe el cliente y utiliza una cookie local HttpOnly y SameSite=Strict. La base de prueba se guarda en `.local/owner.sqlite`, excluida de Git. Los datos locales y publicados están separados.

En el sitio, el acceso se realiza con la cuenta autorizada por el proveedor del alojamiento; no existe registro público ni contraseñas propias. El acceso de pago deberá habilitarse mediante una política de autorización; esta versión no procesa suscripciones ni cobros.

## Datos anteriores

Los pedidos del prototipo anterior permanecen en el almacenamiento del navegador. No se importan automáticamente al negocio central. Si existen registros anteriores legibles, Datos del negocio permite descargar su respaldo CSV. Los ejemplos nunca se envían al servidor.

## Base de datos y publicación

`drizzle/0000_owner_dashboard.sql` contiene la migración inicial. El alojamiento aplica las migraciones y conecta el binding lógico D1 `DB`. La configuración local del sitio se conserva fuera del repositorio público. Para un despliegue propio debe configurarse un proveedor que verifique la identidad del dueño antes de confiar en los encabezados de identidad; no exponer el Worker detrás de un proxy que acepte dichos encabezados del visitante.

`npm run build` genera `dist/server/index.js`, un Worker autónomo con los recursos y la API. El resultado generado y los datos locales no se incluyen en Git. Las migraciones locales se aplican una sola vez al iniciar la base de prueba.

## Verificar

```sh
npm run check
npm run security
npm run build
npm audit --audit-level=low
```

Las pruebas incluyen separación entre dueños, rechazo de solicitudes sin sesión, CSRF, límites de cuerpo y frecuencia, validación, reintentos, versiones y estados. Consulta [SECURITY.md](SECURITY.md) para el alcance y los límites.
