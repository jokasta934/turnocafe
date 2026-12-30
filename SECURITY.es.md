# Seguridad de Atempo

[English](SECURITY.md)

Atempo se publica en Cloudflare Workers con autenticación propia mediante Better Auth y datos en D1. La aplicación no requiere iniciar sesión con ChatGPT.

## Accesos

- Alta de dueños mediante invitaciones privadas; no hay registro público abierto.
- Contraseñas gestionadas mediante hash por Better Auth y cookies HttpOnly, Secure y SameSite=Strict.
- El Worker público elimina cabeceras de identidad recibidas y establece la identidad después de comprobar la sesión.
- Los datos se limitan al negocio autenticado. Recepción y equipos vinculados tienen permisos limitados; administración y ARCSA corresponden al dueño.
- Los códigos de vinculación son de un solo uso y vencen a los cinco minutos. Los tokens de dispositivos se almacenan como hash y admiten vencimiento y revocación.
- Cerrar sesión desde un equipo vinculado revoca actualmente su autorización. No se debe confundir esta acción con cerrar la ventana de Atempo.

## Aplicación y datos

Validación en servidor, consultas SQL parametrizadas, límites de solicitudes y archivos, comprobación de origen para escrituras, versiones contra sobrescrituras e identificadores para evitar duplicados. Los datos variables se muestran con nodos de texto. CSP, HSTS, nosniff, restricciones de marcos y no-store limitan la ejecución y exposición de contenido.

Los adjuntos se limitan por negocio, tipo y tamaño y se descargan con cabeceras restrictivas. Las comprobaciones de firma de archivo son básicas y no sustituyen un antivirus.

La aplicación registra importes manuales y no procesa pagos electrónicos. Una futura pasarela necesitará validación de pagos y webhooks en servidor.

## Secretos y controles continuos

Las configuraciones y copias privadas se excluyen de Git. Los secretos de producción permanecen en el servidor. No publicar archivos de `.local/`, `.env`, `.dev.vars`, configuraciones locales, copias SQL ni registros que contengan enlaces privados.

GitHub Actions ejecuta pruebas, compilaciones, escaneo de secretos en archivos e historial y auditoría de dependencias. Las acciones se fijan por hash y GitHub exige referencias a un commit completo. Solo se admiten acciones de GitHub; el token del flujo es de lectura y no puede aprobar pull requests. Las alertas de dependencias están activas. Las actualizaciones del código y sus paquetes las publica la propietaria; la apertura automática de propuestas está desactivada.

## Respaldos

La restauración local y la recuperación en una base D1 temporal se probaron el 28 de diciembre de 2026. Se corrigió el formato de los bloques de adjuntos del SQL exportado para que puedan reimportarse en D1 sin superar el límite de tamaño de instrucción. La aplicación y sus datos originales no se modificaron en esa prueba.

Procedimiento y resultados: [Respaldos y recuperación](docs/es/RESPALDOS-Y-RECUPERACION.md).
Revisión detallada y límites: [Revisión de seguridad](docs/es/REVISION-SEGURIDAD.md).

## Protección de las cuentas de infraestructura

GitHub y Cloudflare deben tener verificación en dos pasos y códigos de recuperación guardados por su titular. No guardar esos códigos, QR o semillas de autenticador en el repositorio ni compartirlos en el chat. El estado de MFA se confirma en cada cuenta; no se considera activado hasta completar y verificar su configuración.

Las comprobaciones automatizadas no certifican ausencia de vulnerabilidades. Las reglas del firewall, los permisos de la cuenta y las restauraciones periódicas requieren mantenimiento.

## Repositorio público para consulta

El repositorio conserva visibilidad pública y la cuenta propietaria es la única con permisos de escritura. Las invitaciones, colaboradores adicionales y claves de despliegue se revisan al cambiar el acceso.

Las reglas activas cubren todas las ramas y etiquetas:

- Crear o actualizar ramas requiere el rol de administración, que actualmente tiene únicamente la propietaria.
- El borrado de ramas y los pushes que reescriben el historial se bloquean sin excepciones.
- Crear etiquetas requiere administración; las etiquetas existentes no se pueden modificar ni borrar.
- Pull requests, issues, wiki, proyectos y discusiones están desactivados.
- Los flujos de forks requieren aprobación de la propietaria si se vuelve a habilitar la recepción de propuestas.

Las reglas se gestionan en [GitHub](https://github.com/jokasta934/turnocafe/rules). No impiden que la propietaria publique commits nuevos mediante un push normal. Conceder permisos de administración a otra cuenta ampliaría las excepciones y debe revisarse expresamente.

Un repositorio público permite leer, descargar y crear copias del código. Estas copias no otorgan permisos de escritura sobre el original. Mantener el código sin acceso público requiere otra política de visibilidad; compartir la demo no exige publicar el código.
