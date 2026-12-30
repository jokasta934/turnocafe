![Atempo](dist/branding/atempo-wordmark.jpg)

# Atempo Negocios

**Pedidos claros, equipos coordinados y el trabajo en orden.**

[English documentation](README.md)

Atempo es una aplicación web instalable para organizar pedidos entre recepción, producción y el dueño de un negocio. Nació de un problema real en una fábrica de café: instrucciones repartidas entre WhatsApp y cuadernos, dificultad para seguir los pedidos y poca visibilidad del trabajo pendiente.

El proyecto reúne los pedidos en una base central y permite consultarlos desde computadora, celular, tablet y una pantalla de producción. Su implementación actual incluye el flujo de procesamiento de café; la adaptación a otros sectores se desarrolla según las necesidades de cada negocio.

[![Pruebas y seguridad](https://github.com/jokasta934/turnocafe/actions/workflows/security.yml/badge.svg?branch=main)](https://github.com/jokasta934/turnocafe/actions/workflows/security.yml)

[Demo pública](https://atempo-demo.turno-cafe.workers.dev/) · [Aplicación privada](https://atempo.turno-cafe.workers.dev/) · [Instalación local](docs/es/INSTALACION.md) · [Arquitectura](docs/es/ARQUITECTURA.md) · [Seguridad](SECURITY.es.md) · [Documentación](docs/es/README.md)

> La demo se puede explorar sin cuenta y usa datos ficticios que se guardan en la pestaña de cada visitante. La aplicación del negocio requiere autorización. El repositorio no contiene credenciales ni bases de clientes. [Cómo funciona la demo](docs/es/DEMO.md).

## Qué resuelve

| Área | Funciones implementadas |
| --- | --- |
| Pedidos de clientes | Servicios, tipos de café y variedades personalizadas, pesos por proceso, tueste, molienda, empaque y gramos por funda. |
| Pedidos de proveedores | Flujo separado, catálogo de presentaciones, cantidades faltantes, entrega y facturas adjuntas. |
| Idiomas | Interfaz en español e inglés, selector por equipo y etiquetas traducidas en recibos y PDF de ARCSA. |
| Organización | Orden de llegada, búsqueda, filtros, pendientes, listos para retirar e historial de entregados. |
| Clientes y proveedores | Directorios con códigos distintos, búsqueda, preferencias del cliente e importación CSV. |
| Dispositivos | Dueño con cuenta propia y equipos vinculados mediante códigos temporales de un solo uso. |
| Notificaciones | Avisos de pedidos, avances, finalización, clientes, equipos y facturas; recordatorios manuales con enlace al pedido. |
| Pantalla de producción | Vista de televisor conectada a la base central mediante consulta periódica automática. |
| Recibos | Enviar pedido e imprimir como acciones independientes; formato de rollo de 58/80 mm y preparación para recepción en Windows. |
| ARCSA | Módulo exclusivo del dueño: titulares, productos, formularios, notas, fotos/PDF, captura desde móvil y exportación individual o general. |
| Recuperación | Pedidos y facturas con eliminación recuperable; herramientas para verificar respaldos y preparar exportaciones compatibles con D1. |

## Cómo funciona

```mermaid
flowchart LR
    R[Recepción o tablet] -->|Registra el pedido| A[API de Atempo]
    A --> D[(Cloudflare D1)]
    D -->|Consulta periódica| T[Televisor de producción]
    A -->|Avisos Web Push| M[Equipos con notificaciones]
    D --> O[Panel del dueño]
    R -->|Imprimir recibo| P[Impresora de recepción]
```

Recepción registra las instrucciones, confirma el pedido y, si corresponde, imprime el recibo. Producción ve los pendientes y sus indicaciones. Al terminar, el pedido pasa a listos para retirar y después al historial de entregados.

Los precios se ingresan manualmente según lo acordado con el cliente. La aplicación registra importes; no procesa pagos electrónicos ni emite facturación fiscal.

## Tecnologías

- **JavaScript / Node.js 24:** interfaz, reglas de negocio, API, notificaciones, herramientas y pruebas.
- **HTML y CSS:** interfaz adaptable e instalación como PWA.
- **SQL / Cloudflare D1:** almacenamiento central, migraciones y aislamiento de datos por negocio.
- **Python 3:** preparación de respaldos con adjuntos para su reimportación en D1.
- **Cloudflare Workers:** publicación de la aplicación y ejecución de tareas de entrega de avisos.
- **Better Auth:** cuentas y sesiones del dueño.
- **Web Push y service worker:** notificaciones en dispositivos compatibles.
- **pdf-lib y fontkit:** documentos PDF generados en el navegador.
- **GitHub Actions y Dependabot:** comprobaciones del repositorio y seguimiento de dependencias.

## Ejecutar una copia local

Requisitos: **Node.js 24**, npm y **Python 3** para las herramientas y pruebas de respaldos.

```sh
git clone https://github.com/jokasta934/turnocafe.git
cd turnocafe
npm ci
npm run dev
```

Abre **http://127.0.0.1:4178**, elige **Entrar a la vista local** y configura un negocio de prueba. El servidor escucha únicamente en la propia computadora. La base local se guarda en `.local/`, fuera de Git y separada de producción.

La vista local permite probar pedidos y formularios. Las notificaciones remotas requieren la configuración privada de producción; la impresión física depende del equipo y del controlador instalado.

## Estructura

```text
├── dist/                  # Código fuente de la interfaz y recursos estáticos
├── worker/                # API, autenticación, permisos y Web Push
├── lib/                   # Generación de PDF
├── drizzle/               # Migraciones SQL
├── scripts/               # Desarrollo, compilación, seguridad y respaldos
├── tests/                 # Pruebas funcionales, de seguridad y recuperación
├── docs/                  # Guías y resultados de verificaciones
├── .github/               # CI y Dependabot
├── SECURITY.md            # Controles y límites de seguridad
└── wrangler.example.jsonc # Ejemplo sin credenciales para Cloudflare
```

`dist/` contiene fuentes mantenidas en este proyecto. Los resultados generados `dist/server/` y `.cloudflare-build/` no se versionan. Se conserva esta estructura para mantener el flujo de compilación y publicación existente.

## Verificación

```sh
npm run check
npm run security
npm run build
npm run build:cloudflare
npm audit --audit-level=low
```

La última verificación documentada incluye **150 pruebas aprobadas**, revisión de secretos en archivos e historial y restauración del respaldo en una base temporal de Cloudflare. El resultado de CI del commit actual puede consultarse en el enlace superior.

La revisión cubre autorización, separación de negocios, validación en servidor, CSRF, protección del renderizado, límites, duplicados, conflictos de edición, adjuntos y recuperación. Consulta el [informe](docs/es/REVISION-SEGURIDAD.md) para conocer su alcance y limitaciones.

## Alcance actual

Atempo requiere conexión para consultar y guardar datos. La sincronización entre equipos usa sondeo automático, no WebSockets. La instalación es una PWA; no hay paquetes nativos publicados en tiendas.

La recepción de avisos y su presentación dependen de permisos, conexión y ajustes del sistema. La aplicación puede solicitar impresión, pero no confirmar que la impresora entregó papel. El módulo ARCSA organiza información y documentos; no confirma aprobaciones sanitarias.

Inventario general de repuestos, cotizaciones, cobros y reportes contables completos son posibles ampliaciones; no se presentan como funciones ya disponibles.

## Para revisar el proyecto

Empieza por esta página, continúa con [Arquitectura](docs/es/ARQUITECTURA.md) y consulta los [flujos de uso](docs/es/OPERACION.md). Para comunicar un problema, describe los pasos, el comportamiento esperado y el resultado observado usando datos ficticios. No adjuntes datos de clientes, códigos de acceso ni respaldos.
