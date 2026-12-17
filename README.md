# Atempo · Panel del dueño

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


## Recepción e impresión Epson en Windows

Se guardan pedidos con teléfono, fecha de ingreso, café bola/lavado/honey/verde,
pesos por tipo, servicios, tueste, empaque, notas y observaciones. Los nuevos
pedidos usan libras por defecto; los anteriores conservan sus kilos. Los pesos
posteriores son opcionales y siempre se registran en libras. Los datos se guardan
en la base central antes de solicitar impresión.

En **Mi negocio → Impresión en recepción** se puede elegir 80 o 58 mm, activar
impresión al enviar y probar el recibo. Cada tarjeta permite abrir su recibo de
nuevo sin crear otro pedido. Cambios de estado, sondeos y ediciones no imprimen
automáticamente. El indicador de revisión pendiente es local a esa computadora;
no es una cola de impresión central ni una confirmación de salida de papel.

### Preparación de recepción

1. Abrir el sitio en Chrome con la cuenta autorizada. Hoy el acceso sigue siendo
   del dueño; todavía no existe una cuenta limitada independiente para recepción.
2. Descargar **Descargar acceso para Windows** desde Mi negocio. El archivo
   `recepcion-windows.cmd` abre el sitio en un perfil de Chrome exclusivo.
3. Ejecutar el acceso y elegir **1 (configuración)**. Iniciar sesión en ese perfil,
   abrir Mi negocio, elegir el ancho real del rollo y pulsar **Probar recibo**.
4. Pulsar **Imprimir recibo**, seleccionar la cola Epson que ya imprime en esa
   computadora y ajustar el tamaño del papel en el controlador (rollo 80/58 mm),
   escala 100%, sin encabezados ni pies de Chrome. Confirmar que sale bien.
5. Cerrar la ventana de recepción, volver a ejecutar el acceso y elegir
   **2 (impresión automática)**. Este modo usa `--kiosk-printing` en ese perfil.
   No cambia la configuración del programa de facturación ni las preferencias
   globales de Windows. Si Chrome conserva procesos del perfil en segundo plano,
   cerrar ese perfil antes de cambiar de modo.
6. Crear un pedido de prueba y pulsar **Enviar pedido e imprimir**. Revisar el
   papel. Si falla o se cancela, abrir **Recibo → Imprimir recibo**; no volver a
   registrar el pedido. Probar también el programa habitual de facturación.

La recepción debe mantener internet para guardar; un fallo de red no debe
mostrarse como guardado. Los reintentos usan el mismo identificador del formulario.
No hay instalación remota ni prueba física realizada en la Epson de la fábrica:
la aplicación solo puede solicitar impresión a Chrome, no certificar que salió
el papel ni detectar que la Epson está desconectada o sin papel. En Chrome normal
se abre el diálogo de impresión; el modo automático requiere abrir el acceso
especial después de configurar y probar la Epson. Tablet y televisor siguen con
la actualización periódica existente, sin nueva vinculación de dispositivos.


## Actualización automática de TV

El enlace `?pantalla=tv` abre directamente el televisor después de iniciar sesión.
Recepción y TV consultan la misma base por negocio. Cada pantalla consulta cambios
cada 2 segundos, sin recargar la página ni volver a imprimir. No se reconstruyen
las tarjetas si los pedidos no cambiaron. Un aviso en la TV muestra la última
actualización o la pérdida de conexión; se conserva la última lista y se reintenta
con espera progresiva de hasta 15 segundos. Al recuperar internet o volver a la
ventana, se intenta actualizar inmediatamente. La latencia normal es de unos 2
segundos más el tiempo de red: es sondeo automático, no WebSockets.

En pestañas del mismo navegador, BroadcastChannel solicita una consulta inmediata
cuando otra pestaña guarda un cambio; no transmite datos de clientes. En equipos
separados cada pantalla consulta la base central. Los formularios abiertos conservan
sus datos y se mantiene la protección de versiones para conflictos. Todavía se
requiere la cuenta autorizada en los dispositivos; no se ha implementado un código
de vinculación con permisos exclusivos de lectura para el televisor.


## Directorio de clientes

Atempo dispone de clientes por negocio en D1 (`tc_customers`). El código `CL-000001`
se deriva de una clave global INTEGER PRIMARY KEY AUTOINCREMENT; se asigna en la
base, no depende del nombre ni del celular, no se reutiliza y permanece al editar.
Las coincidencias de nombre normalizado + celular normalizado dentro de un negocio
se reutilizan; mismo nombre con distinto celular permite fichas separadas. Dos
personas con exactamente el mismo nombre y celular comparten la ficha en esta
versión, por lo que recepción debe revisar esas coincidencias.

Clientes permite buscar por nombre, código o celular, editar preferencias y crear
un pedido con la ficha seleccionada. La casilla explícita del pedido guarda como
habituales los servicios y especificaciones revisados, sin copiar peso ni fecha.
Nombre, teléfono, instrucciones y código quedan como copia histórica en el pedido.
Los pedidos anteriores no se enlazan automáticamente por semejanza de nombres.

La importación de bases previas admite **CSV UTF-8 exportado desde Excel**, con
selección de columnas de nombre/celular, revisión y confirmación. No se abre XLSX
nativo en esta versión. Las columnas de celular deben guardarse como texto para no
perder ceros ni convertir números a notación científica. Hasta 5000 filas y 2 MB
por archivo; los lotes de 20 se validan antes de guardar. Reimportar coincidencias
exactas no cambia los códigos ni sobrescribe preferencias. Si un lote falla,
pueden reintentarse las filas revisadas sin duplicar los lotes ya guardados.

Los cuadernos y el Excel real de Lojanías aún no se han recibido/importado. No se
incluyen datos reales de clientes en el repositorio. La interfaz y recibos usan
Atempo; el enlace y repositorio conservan su dirección actual para continuidad.


## Cálculo de precios

Tarifas iniciales en centavos USD por libra de café trillado: Secado 10, Trillado 10,
Mallado 10, Tostar 35, Moler 10 y Empaquetar 15. Fundas transparentes de libra:
15 centavos/unidad; negras de libra: 65. Muestra/cata, Selección, Granel, otros
servicios y otras fundas quedan pendientes hasta confirmar tarifas. Cada negocio
puede editar sus tarifas desde Mi negocio; vacío significa pendiente y cero es
una tarifa gratuita explícita.

La base de todos los procesos es el peso del café trillado registrado en libras.
Nunca se sustituye por el peso recibido ni por un peso posterior de tostado. Si
falta el peso trillado, se mantiene el total final pendiente y se muestran solo
los renglones de fundas que puedan calcularse. Se redondea cada renglón a centavos (mitades hacia
arriba) y se suman los renglones. Las fundas usan exclusivamente la cantidad real
entera ingresada al terminar, nunca el cociente peso/gramos. Un valor pendiente
impide mostrar un total final y se presenta solo subtotal con sus pendientes.

El servidor asigna la copia de tarifas al crear el pedido; ignora totales enviados
por el navegador. Las ediciones posteriores y cambios de estado conservan esas
tarifas aunque el negocio cambie la lista. Se calcula el importe actualizado al
editar el peso trillado o la cantidad real de fundas del mismo pedido. Un pedido
anterior sin tarifas sigue sin cotizar hasta que se edite/guarde; no se reprician
registros históricos automáticamente. Recibos y CSV incluyen el desglose/importes;
la TV no muestra importes. No se registran pagos, impuestos ni facturas fiscales.

Presentaciones rápidas de empaque: 200 g, 250 g y 400 g. Personalizar gramos permite
indicar otros pesos, sin cambiar la tarifa por funda ni estimar cantidades.


Corrección de base de cobro: las reglas de precio usan únicamente la entrada
`intake.weights` con `stage: Trillado`. El campo visible "Peso del café trillado
para cobro (lb)" edita ese mismo registro, sin duplicarlo entre los pesos de proceso.
Los pedidos creados antes de esta corrección conservan sus tarifas, pero si no
tienen peso trillado ahora muestran precio incompleto hasta registrar ese peso.
No se inventa ni se rellena automáticamente con el peso recibido.


## App instalable y equipos de recepción

Atempo incluye manifest, iconos propios (180/192/512), instrucciones de instalación
para Safari en iPhone y Chrome/Edge en Windows, y un service worker sin caché de
páginas ni API. Instalar no autentica ni habilita registros sin conexión. La
impresión silenciosa de Epson sigue requiriendo el acceso Windows especial.

El dueño puede generar códigos de 8 dígitos, vigencia 5 minutos, de un solo uso.
La vinculación crea un permiso revocable de recepción por 90 días. El servidor
almacena SHA-256 del código y del token aleatorio de 256 bits; la cookie de
producción es __Host-atempo_device, Secure, HttpOnly, SameSite=Strict, Path=/.
Los intentos de canje se limitan por IP y las mutaciones comprueban Origin.
Recepción puede consultar/registrar/editar pedidos y clientes, y usar la impresión;
no puede cambiar tarifas, modificar el negocio, importar bases ni generar códigos.
Los permisos se verifican en API incluso si hay identidad de dueño en el navegador.
Usar un perfil exclusivo de recepción, sin iniciar sesión en la cuenta del dueño.

Las cuentas de dueño nuevas sin negocio existente ni autorización explícita se
rechazan en producción; no hay registro público de empresas ni acceso automático
por iniciar sesión.
Los tests crean negocios solo con LOCAL_PREVIEW, variable exclusiva del servidor.

**Acceso por código activado:** la pantalla de entrada del sitio puede abrirse sin
cuenta de ChatGPT. Clientes, pedidos y administración permanecen protegidos en la
API por la cuenta del dueño existente o por un permiso de recepción revocable.
No hay registro público de negocios. El dueño sigue iniciando sesión con su cuenta.

Para autorizar Windows: en el celular del dueño, abrir **Mi negocio → Equipos
autorizados → Generar código de vinculación**. En un perfil exclusivo de Chrome o
Edge de recepción, abrir Atempo, pulsar **Vincular dispositivo** e
introducir el código antes de cinco minutos. No compartir la cuenta del dueño.

Para autorizar otro dueño del mismo negocio, configurar exclusivamente en el
servidor el secreto `ATEMPO_OWNER_ACCESS`, una lista JSON de objetos con `email`
y `businessId`. Usar el ID real de un negocio existente. Nunca incluir correos
reales ni autorizaciones en el código, los archivos estáticos o el repositorio.
La identidad procede del inicio de sesión de Sites, no de formularios del cliente.
El primer acceso autorizado vincula el correo con la identidad estable en
`tc_owner_accounts`; otra cuenta con el mismo correo se rechaza. No se crea un
negocio nuevo ni se reemplaza el acceso del dueño original. Todas las operaciones
quedan restringidas al negocio asignado, incluyendo tarifas y equipos. Para
revocar ese permiso, retirar la entrada del secreto y volver a desplegar. El
servidor comprueba la autorización en cada solicitud; no basta con una vinculación
histórica en la base. No hay envío automático de invitaciones por correo.


## Despliegue independiente en Cloudflare

La publicación nueva usa `npm run build:cloudflare` y `worker/cloudflare.js`.
El archivo `wrangler.example.jsonc` es una plantilla: copiar a
`wrangler.local.json` (ignorado), configurar el ID de D1 y el origen HTTPS real.
Esta publicación no utiliza autenticación de Sites: borra toda identidad
`oai-authenticated-user-*` recibida del navegador y acepta solo sesiones de Atempo
o permisos revocables de recepción. La versión alojada en Sites se mantiene
separada; no copiar sus pedidos a la nueva base.

1. Autorizar Wrangler por OAuth con permisos de Workers y D1, sin claves en el repo.
2. Crear la base D1 y aplicar `drizzle/` con `wrangler d1 migrations apply DB --remote`.
3. Configurar `APP_ORIGIN` como el origen HTTPS exacto. Guardar por `wrangler secret`
   `BETTER_AUTH_SECRET` (aleatorio, mínimo 32 caracteres) y `ATEMPO_ACTIVATIONS`.
4. Una activación contiene `tokenHash`, `email`, `name`, `businessName`, `businessId`
   y `expiresAt` en milisegundos. `tokenHash` es SHA-256 de `atempo-activate:` seguido
   de un token aleatorio de 32 bytes codificado como 64 caracteres hexadecimales.
   Compartir el token únicamente mediante el fragmento `/#activar=TOKEN`; se retira
   de la dirección al abrirlo y nunca se guarda en archivos ni en el código.
5. Construir y publicar con `wrangler deploy --config wrangler.local.json`.
   Comprobar en producción el flujo completo antes de dar por finalizada la migración.

El dueño elige su contraseña (12–128 caracteres). Better Auth gestiona hash scrypt,
cookies HttpOnly/Secure/SameSite=Strict, sesiones en D1 y cierre de sesión. No hay
registro público; los endpoints originales de registro de Better Auth no se exponen.
La activación reserva su hash una sola vez, determina el correo y negocio desde el
servidor, y crea un negocio vacío. Si una activación falla después de reservarse,
el administrador debe revisar el estado antes de emitir otro enlace; nunca se
reutiliza automáticamente un token consumido. Para recuperar una cuenta existente,
emitir una nueva activación con `mode: "reset"`, el mismo correo y negocio.
La recuperación cambia la contraseña y revoca sesiones existentes; no envía correos
automáticamente. No solicitar contraseñas en el chat.

El acceso especial de impresión Windows se descarga con la dirección del nuevo
servidor. Las autorizaciones de dispositivos y apps instaladas en la dirección
anterior no se transfieren entre dominios: vincular e instalar nuevamente.


La publicación independiente está disponible en
https://atempo.turno-cafe.workers.dev/ . Se verificó en Cloudflare el flujo de
activación, inicio/cierre de sesión, registro de pedido, consulta desde recepción
vinculada y rechazo de administración desde recepción. La cuenta y los registros
temporales de verificación se retiraron. El dueño debe completar su activación
privada; ese enlace y los secretos no se guardan en el repositorio. La publicación
anterior de Sites sigue separada y no recibió estos cambios de autenticación.


## Notificaciones de nuevos pedidos

En la app del dueño: **Mi negocio → Notificaciones → Activar notificaciones**.
En un equipo vinculado: **Mi dispositivo → Notificaciones → Activar
notificaciones**. Autorizar el permiso y pulsar **Enviar prueba** en cada equipo. En iPhone se
requiere iOS 16.4 o posterior y abrir Atempo desde su icono en la pantalla de inicio.
Los equipos vinculados solo pueden registrar, consultar, probar o retirar su propia
suscripción. No pueden administrar la del dueño ni la de otro equipo. El permiso se
activa por dispositivo; no es necesario dejar la app abierta. La entrega y el
sonido dependen de la conexión y los ajustes de notificaciones/Concentración del SO.

Configurar `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` y `VAPID_SUBJECT` mediante
`wrangler secret`. Las claves se generan como ECDSA P-256; la pública es el punto
sin comprimir (65 bytes) y la privada el parámetro `d` del JWK, ambos en base64url.
El asunto es un origen HTTPS de contacto del servicio. Nunca rotar estas claves
sin planificar la renovación de las suscripciones. Solo la clave pública se entrega
al navegador autenticado; endpoints y claves de las suscripciones quedan en D1.

Cada pedido nuevo encola sus entregas al dueño y los equipos vinculados con avisos
activados dentro de la misma transacción del pedido.
Una repetición de la operación o una edición no generan otro aviso. El envío se
inicia con `waitUntil`; un cron por minuto recupera pendientes y arrendamientos
vencidos, hasta cinco intentos. Una caída del proveedor no convierte en fallido un
pedido guardado. Los endpoints 404/410 se retiran. Un tag estable reduce avisos
repetidos si el proveedor aceptó el envío y la respuesta se perdió. No se promete
entrega exactamente una vez. Los avisos muestran número del pedido, sin nombre,
celular ni instrucciones del cliente en la pantalla bloqueada.

Las suscripciones se eliminan al desactivarlas desde ese dispositivo, al cerrar
sesión mediante la app y al recuperar la contraseña. No se cachean pedidos ni
credenciales; el service worker solo presenta el aviso y abre el cuaderno al tocarlo.


## Dispositivos de empleados (Android y tablet)

Abrir la dirección de Cloudflare en Chrome, instalar Atempo desde el botón o el
menú Añadir a pantalla de inicio, y abrir el icono instalado. El empleado pulsa
**Vincular dispositivo**; el dueño genera un código desde **Mi negocio → Equipos
autorizados**, con un nombre reconocible (por ejemplo, Celular de fábrica - Juan).
Cada equipo utiliza su propio código de 8 dígitos, de un solo uso y vigente cinco
minutos. El dueño puede revocar cada equipo de forma independiente. No se comparte
su contraseña. Los equipos mantienen permisos operativos de pedidos y clientes;
no administran tarifas, importaciones, notificaciones del dueño ni otros equipos.
La etiqueta del dispositivo se muestra en lugar de presentar todos como recepción.

En Android/iPhone/iPad, la impresión automática parte desactivada cuando no existe
una preferencia guardada. Guardar un pedido desde un móvil con esa opción apagada
no abre el recibo ni el diálogo de impresión; el recibo sigue disponible manualmente.
Las preferencias de impresión existentes de Windows se conservan. Los pedidos
se sincronizan con el dueño y los demás equipos del mismo negocio; requieren internet.


Al canjear un código válido se encola un aviso de nuevo dispositivo exclusivamente
para las suscripciones del dueño del mismo negocio. Se confirma la creación del
equipo y el consumo del código antes de iniciar el envío; las entregas se guardan
en `tc_push_device_deliveries` dentro de esa transacción. El aviso incluye el
nombre del equipo y no contiene códigos, tokens ni claves. Generar un código sin
canjearlo no notifica. Se reutiliza el envío cifrado y la recuperación por cron,
con un máximo de cinco intentos por suscripción.

Revocar o desvincular un equipo elimina sus suscripciones y entregas pendientes.
Antes de enviar pedidos se retiran las de equipos vencidos y se vuelve a validar
la vigencia del destinatario. Los equipos no reciben avisos de nuevas vinculaciones.
Cerrar la app conserva los avisos; cerrar sesión o desvincularla los desactiva en
ese dispositivo. Las notificaciones del dueño ya activadas siguen vigentes sin
rotar claves ni pedir un permiso nuevo.
