// IA: entiende el mensaje (texto o audio) y extrae datos en JSON.
// No redacta respuestas: el asistente sólo envía textos aprobados de las tablas o de reglas.ts.
import type { Campo, Gestion, Tema } from './tipos.ts';

export type Media = { kind: 'audio' | 'image'; mimeType: string; data: string };
export type Lectura = {
  intencion: 'saludo' | 'menu' | 'consulta' | 'gestion' | 'estado_ticket' | 'humano' | 'respuesta' | 'cancelar' | 'gracias' | 'otra';
  transcripcion?: string;
  tema_id?: string;
  gestion_id?: string;
  gestion_candidatos?: string[];
  campos?: { id: string; valor: string }[];
  afirma?: boolean;
  niega?: boolean;
  termino_adjuntos?: boolean;
  ticket_numero?: string;
  destino_humano?: 'ejecutiva' | 'administracion' | 'agente';
  fuera_de_alcance?: boolean;
};

const s = { type: 'string' };
export const SCHEMA = {
  type: 'object',
  properties: {
    intencion: { type: 'string', enum: ['saludo', 'menu', 'consulta', 'gestion', 'estado_ticket', 'humano', 'respuesta', 'cancelar', 'gracias', 'otra'] },
    transcripcion: s, tema_id: s, gestion_id: s,
    gestion_candidatos: { type: 'array', items: s },
    campos: { type: 'array', items: { type: 'object', properties: { id: s, valor: s }, required: ['id', 'valor'] } },
    afirma: { type: 'boolean' }, niega: { type: 'boolean' }, termino_adjuntos: { type: 'boolean' },
    ticket_numero: s,
    destino_humano: { type: 'string', enum: ['ejecutiva', 'administracion', 'agente'] },
    fuera_de_alcance: { type: 'boolean' },
  },
  required: ['intencion'],
};

const describirCampo = (c: Campo) => `${c.id}(${c.tipo}${c.opciones ? ': ' + c.opciones.join('|') : ''}${c.requerido === false || c.tipo === 'adjuntos' ? ', opcional' : ''})`;

export function systemPrompt(ctx: {
  rol: string; hoy: string; temas: Tema[]; gestiones: Gestion[];
  gestion_actual?: Gestion | null; campo_pedido?: Campo | null; confirmando?: boolean;
}) {
  const actual = ctx.gestion_actual
    ? `El usuario está cargando la gestión "${ctx.gestion_actual.id}". ${ctx.confirmando ? 'El asistente le mostró el resumen y le preguntó si lo carga (sí/no).' : `El asistente le está pidiendo el dato "${ctx.campo_pedido?.id}" con la pregunta: "${ctx.campo_pedido?.pregunta}".`}`
    : 'El usuario no está cargando ninguna gestión.';
  return `Sos el lector de mensajes del asistente de WhatsApp de Brugali para su red de locales (franquiciados, encargados y colaboradores). El asistente carga reclamos y solicitudes como tickets y comunica con la ejecutiva o Administración. Hoy es ${ctx.hoy}. El usuario es ${ctx.rol}.
Tu trabajo es SOLO interpretar el mensaje y devolver JSON. Nunca redactes respuestas ni inventes datos.
${actual}

Intenciones:
- "menu": pide ver el menú o las opciones.
- "consulta": pregunta algo que se responde con información (manuales, recetas, procedimientos, novedades). Si coincide con la base de conocimiento, elegí "tema_id".
- "gestion": quiere hacer un reclamo, pedido o solicitud que genera un ticket. Elegí "gestion_id" del catálogo. Si dudás entre varias, dejá gestion_id vacío y poné hasta 4 ids en "gestion_candidatos".
- "respuesta": contesta lo que el asistente le pidió (un dato, sí/no, una opción). Completá "campos", "afirma" o "niega".
- "estado_ticket": quiere saber cómo va un ticket o reclamo. Si dice el número, ponelo en "ticket_numero".
- "humano": pide hablar con una persona. "destino_humano": ejecutiva (su ejecutiva de cuenta), administracion o agente.
- "cancelar": quiere cortar la gestión en curso o volver a empezar.
- "saludo", "gracias" (agradece o se despide), "otra".
- "fuera_de_alcance"=true si pide algo ajeno a la operación del local y a Brugali (otras empresas, temas personales, clima, política). En ese caso intencion=otra.

Reglas de extracción:
- "campos": SOLO datos que el usuario dijo explícitamente, con el id del campo de la gestión. Fechas en dd/mm/aaaa; números sólo con dígitos; opciones con el texto exacto de la opción.
- Si contesta el dato pedido, ponelo con el id de ese campo aunque sea una palabra suelta.
- Si dice que no quiere agregar más archivos o escribe "listo"/"finalizar", termino_adjuntos=true.
- Si hay audio: transcribilo literal en "transcripcion" y analizá lo que dice.
- Si el usuario cambia de tema en medio de una gestión, marcá la nueva intención igual.

Base de conocimiento (tema_id: tema · palabras clave):
${ctx.temas.map((t) => `  ${t.id}: ${t.tema} · ${t.palabras_clave}`).join('\n') || '  (vacía)'}

Catálogo de gestiones (gestion_id: nombre · cuándo · campos):
${ctx.gestiones.map((g) => `  ${g.id}: ${g.nombre} · ${g.cuando} · ${g.campos.map(describirCampo).join(', ')}`).join('\n')}`;
}

const PRIMARY = () => Deno.env.get('BRG_GEMINI_MODEL') || 'gemini-3.5-flash';
const FALLBACK = 'gemini-2.5-flash-lite';

export async function leer(system: string, texto: string, media: Media[], fetcher = fetch): Promise<Lectura> {
  const key = Deno.env.get('GEMINI_API_KEY');
  if (!key) throw new Error('GEMINI_API_KEY_FALTANTE');
  let last: unknown;
  for (const model of [PRIMARY(), FALLBACK]) {
    try {
      const r = await fetcher(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST', signal: AbortSignal.timeout(14000),
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: 'user', parts: [{ text: texto || '(sin texto)' }, ...media.map((m) => ({ inlineData: { mimeType: m.mimeType, data: m.data } }))] }],
          generationConfig: {
            responseMimeType: 'application/json', responseJsonSchema: SCHEMA, maxOutputTokens: 2048,
            thinkingConfig: model === FALLBACK ? { thinkingBudget: 0 } : { thinkingLevel: 'MINIMAL' },
          },
        }),
      });
      if (!r.ok) throw new Error('GEMINI_HTTP_' + r.status);
      const data = await r.json();
      const out = (data?.candidates?.[0]?.content?.parts || []).filter((p: any) => !p.thought && typeof p.text === 'string').map((p: any) => p.text).join('');
      const parsed = JSON.parse(out.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, ''));
      if (!parsed || typeof parsed.intencion !== 'string') throw new Error('GEMINI_SALIDA_INVALIDA');
      return parsed as Lectura;
    } catch (e) { last = e; }
  }
  throw last instanceof Error ? last : new Error('GEMINI_NO_DISPONIBLE');
}
