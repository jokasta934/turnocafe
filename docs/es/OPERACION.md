# Flujos de uso

[English](../OPERATIONS.md)

## Registrar y seguir un pedido

1. En **Nuevo pedido**, elegir cliente o proveedor.
2. Para un cliente, buscar su ficha o completar sus datos, marcar tipos de café, servicios y especificaciones. Las variedades adicionales se pueden escribir manualmente.
3. Para un proveedor, seleccionar las presentaciones y cantidades. La fecha de entrega puede dejarse vacía.
4. Revisar y pulsar **Enviar pedido**. La impresión es una acción posterior independiente.
5. Consultar las tarjetas por orden de llegada. Los listos para retirar aparecen en su filtro y las entregas confirmadas pasan al historial.

Las indicaciones se muestran directamente en la tarjeta. Los pesos por proceso y los precios acordados se pueden completar manualmente. Si el servidor informa un conflicto de versión, volver a abrir el pedido actualizado antes de guardar.

## Vincular equipos

El dueño abre **Vincular dispositivos**, escribe una etiqueta reconocible y genera un código. El equipo abre Atempo y canjea ese código desde **Vincular dispositivo**. Cada código sirve una sola vez y vence a los cinco minutos.

Cerrar una ventana conserva la autorización. **Desvincular este dispositivo** revoca su acceso solo después de confirmarlo y requiere un código nuevo. La revocación desde el panel del dueño también requiere confirmación. Abrir otro navegador no garantiza que utilice la misma autorización local. El acceso de los equipos se valida independientemente de la sesión del dueño.

## Notificaciones

Activar los permisos en cada equipo. La configuración incluye prueba remota, prueba local y reparación de la suscripción. **Enviar alerta** en un pedido genera un recordatorio para las suscripciones activas del negocio, con una espera de 30 segundos para evitar repeticiones.

Al tocar un aviso de pedido se abre la orden correspondiente. La recepción y la presentación dependen del navegador, los permisos, la conexión y los ajustes del sistema. No interpretar el estado de envío como prueba de recepción en pantalla.

## Televisor

Abrir el modo televisor desde Atempo o utilizar `?pantalla=tv` después de autorizar el equipo. La pantalla consulta automáticamente la base central y muestra el estado de conexión. Las pruebas de transmisión inalámbrica dependen del televisor y del sistema utilizado y no están implementadas como una integración universal.

## Impresión en Windows

Configurar la impresora y el tamaño del rollo en el controlador de Windows. Atempo permite preparar recibos de 58/80 mm. Probar primero un recibo en el navegador y ajustar el papel, la escala y los encabezados.

El acceso `recepcion-windows.cmd` utiliza un perfil de Chrome dedicado y ofrece un modo con `--kiosk-printing`. El botón **Imprimir recibo** sigue siendo la acción que solicita la impresión. La aplicación no detecta papel, errores del dispositivo ni salida física del recibo.

## ARCSA

Solo el dueño accede al módulo. Permite seleccionar una persona, completar la información del producto, datos adicionales y datos del titular, adjuntar fotos/PDF y descargar fichas o el PDF general.

Los datos del titular se comparten entre los productos de esa persona. Las respuestas y documentos organizan la información recogida; una casilla marcada no equivale a una aprobación de la autoridad sanitaria.

## Idioma y presentación

El selector de la barra superior permite elegir español o inglés. La preferencia se conserva en ese navegador. Los nombres, notas, instrucciones y demás datos ingresados no se traducen. Los recibos y PDF de ARCSA utilizan las etiquetas del idioma elegido; los documentos ya descargados no cambian. Las suscripciones de notificaciones se actualizan al idioma elegido al abrir la aplicación.

## Uso desde el celular

La cabecera muestra Atempo y el menú. **Nuevo pedido** permanece junto al título. Los botones **Clientes / Proveedores** separan las dos colas; la búsqueda y los filtros **Pendientes, Listos, Hoy y Atención** permiten encontrar el trabajo. La barra inferior lleva a pedidos, clientes e historial.

Las tarjetas mantienen visibles las indicaciones. **Ver pedido** abre sus datos y **Marcar listo / Confirmar entrega** avanza el trabajo con confirmación. El botón de tres puntos reúne imprimir recibo, enviar alerta y eliminar; los pedidos de proveedores incluyen también factura y faltantes. El selector de idioma está dentro del menú en celular.

## Inicio de la aplicación

Atempo presenta el logo en tamaño contenido y lo desplaza hacia la cabecera al mostrar el esqueleto de la interfaz. El esqueleto permanece mientras se comprueban el acceso y los pedidos; no utiliza datos anteriores. La pantalla de acceso solo se muestra si hace falta iniciar sesión. Si falla la carga, aparece un mensaje y **Volver a intentar**. Las animaciones respetan la preferencia de movimiento reducido.

El primer aviso visual de una PWA instalada lo genera el sistema a partir del manifiesto. El icono de alta resolución y el color de fondo están definidos allí; su renovación en una instalación existente depende del navegador.
