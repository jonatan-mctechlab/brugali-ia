# Asistente IA de Brugali

Cerebro conversacional del bot de WhatsApp para la red de locales (franquiciados, encargados y colaboradores).
Según la propuesta funcional, el bot sólo carga tickets y comunica con la ejecutiva o Administración:
menú de 4 opciones para franquiciados y encargados, y de 2 opciones para el local.
Botmaker sigue siendo el canal, la consola de agentes, las colas y las plantillas. Esta función
entiende cada mensaje con Gemini y decide con reglas fijas: la IA no redacta respuestas ni elige
pipelines, montos o datos del ticket.

## Cómo funciona

1. La acción de código `botmaker/BRG-PROCESAR-TURNO.js` manda cada mensaje a `brg-bot`.
2. `brg-bot` identifica el teléfono (tabla `brg_contactos_prueba` o Apps Script `buscarContacto`)
   y carga rol y sucursales.
3. Gemini clasifica el mensaje: consulta de la base de conocimiento, gestión del catálogo, estado de
   ticket, pedido de hablar con una persona.
4. Las gestiones (`brg_gestiones`) definen qué datos pedir, cómo validarlos y a qué pipeline y etapa
   de HubSpot van. El bot pide sólo lo que falta, muestra un resumen y carga el caso al confirmar.
5. Cada caso queda en `brg_casos` con clave de idempotencia. Con `BRG_HUBSPOT_MODO=real` se envía a
   HubSpot; si no, queda en modo sombra con número `BRG-<id>`.

## Tablas editables

| Tabla | Qué controla |
| --- | --- |
| `brg_gestiones` | Catálogo de gestiones: campos, preguntas, asunto, pipeline, etapa, roles |
| `brg_responsables` | Responsable por área (owner de HubSpot) y textos fuera de horario |
| `brg_conocimiento` | Respuestas aprobadas por tema (hoy apagadas: el bot nuevo no responde contenido) |
| `brg_ejecutivas` | Sucursal → ejecutiva y clave de cola en Botmaker |
| `brg_contactos_prueba` | Números de prueba con rol y sucursales |

## Secrets de la función (Supabase → Edge Functions → Secrets)

| Nombre | Para qué |
| --- | --- |
| `BRG_INTEGRATION_TOKEN` | Valor del header `X-BRG-Integration` (el mismo que el Secret de Botmaker) |
| `GEMINI_API_KEY` | Lectura de mensajes y audios |
| `BRG_APPS_SCRIPT_URL` | URL `/exec` del Apps Script de Brugali (contactos y productos) |
| `BRG_BOTMAKER_TOKEN` | Firmar adjuntos privados de Botmaker (audios) |
| `BRG_TESTERS` | Opcional: teléfonos habilitados durante el piloto, separados por coma |
| `BRG_HUBSPOT_TOKEN` / `BRG_HUBSPOT_MODO` | Token de app privada y `real` para enviar a HubSpot |
| `BRG_HORARIO` | Opcional: horario de ejecutivas y Administración, por defecto `1-5 08:00-17:00` (hora argentina) |

## Desarrollo

```
deno test -A tests/
deno run -A scripts/generar-semilla.ts   # regenera la carga de gestiones desde semilla.ts
```
