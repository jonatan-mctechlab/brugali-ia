// brg-bot · cerebro conversacional del asistente de Brugali para su red de locales.
// Botmaker es el transporte: manda cada mensaje y muestra la respuesta. Los casos van a HubSpot
// (o quedan registrados en modo sombra mientras BRG_HUBSPOT_MODO no sea "real").
import { leer, systemPrompt, type Lectura, type Media } from './ai.ts';
import { turno } from './brain.ts';
import { descargar } from './media.ts';
import { descripcionTicket, hoyAR, propiedadesTicket } from './reglas.ts';
import { type Adjunto, type Caso, estadoInicial, type Estado, type Gestion, type Rol, type Salida, type Sucursal, type Tema } from './tipos.ts';

const IDENT_HORAS = 6;
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const clave10 = (n: string) => n.replace(/\D/g, '').slice(-10);

async function sha(v: string) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v));
  return Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('');
}
function igual(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

// ───── Acceso a datos (PostgREST con la clave de servicio, sólo del lado servidor)
export type Db = (path: string, init?: RequestInit) => Promise<any>;
export const db: Db = async (path, init = {}) => {
  const url = Deno.env.get('SUPABASE_URL')!, key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const r = await fetch(`${url}/rest/v1/${path}`, {
    ...init, headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'return=representation', ...(init.headers || {}) },
  });
  if (!r.ok) throw new Error(`DB_${r.status}: ${(await r.text()).slice(0, 200)}`);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
};

// ───── Apps Script de Brugali (contactos y productos)
export async function appsScript(params: Record<string, string>): Promise<any> {
  const base = (Deno.env.get('BRG_APPS_SCRIPT_URL') || '').trim();
  if (!base) throw new Error('APPS_SCRIPT_URL_FALTANTE');
  const u = new URL(base);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  const r = await fetch(u, { signal: AbortSignal.timeout(9000) });
  if (!r.ok) throw new Error('APPS_SCRIPT_' + r.status);
  return JSON.parse(await r.text());
}

// ───── HubSpot
const hubspotReal = () => Deno.env.get('BRG_HUBSPOT_MODO') === 'real' && !!Deno.env.get('BRG_HUBSPOT_TOKEN');
async function hubspot(path: string, init: RequestInit = {}) {
  const token = (Deno.env.get('BRG_HUBSPOT_TOKEN') || '').trim();
  const r = await fetch(`https://api.hubapi.com${path}`, {
    ...init, signal: AbortSignal.timeout(10000),
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init.headers || {}) },
  });
  const t = await r.text();
  if (!r.ok) throw new Error(`HUBSPOT_${r.status}: ${t.slice(0, 200)}`);
  return t ? JSON.parse(t) : null;
}

export type Deps = {
  db: Db; leer: typeof leer; descargar: typeof descargar; appsScript: typeof appsScript;
  hubspot: typeof hubspot; hubspotReal: () => boolean; now: () => Date;
};
const DEPS: Deps = { db, leer, descargar, appsScript, hubspot, hubspotReal, now: () => new Date() };

type Sesion = { contact_ref: string; estado: Estado; ultimo_id: string | null; ultima_respuesta: any };

async function identificar(e: Estado, telefono: string, d: Deps): Promise<Estado> {
  const fresco = e.identificado_en && d.now().getTime() - Date.parse(e.identificado_en) < IDENT_HORAS * 3600e3;
  if (e.rol && fresco) return e;
  const prueba = await d.db(`brg_contactos_prueba?telefono=eq.${clave10(telefono)}&activo=eq.true&select=rol,sucursales`);
  let rol: Rol | null = null, sucursales: Sucursal[] = [];
  if (prueba?.[0]) {
    rol = prueba[0].rol; sucursales = (prueba[0].sucursales || []).map((s: any) => ({ id: String(s.id), nombre: String(s.nombre ?? s.id) }));
  } else {
    try {
      const r = await d.appsScript({ api: 'buscarContacto', tel: telefono });
      if (r?.code === 200 && r.data?.rol) {
        // Franquiciados y encargados comparten menú; el resto es local / colaborador.
        rol = /^(franq|encarg)/i.test(String(r.data.rol)) ? 'Franquiciados' : 'Colaborador';
        sucursales = (Array.isArray(r.data.sucursales) ? r.data.sucursales : []).map((s: any) => ({ id: String(s.value ?? s.id ?? s), nombre: String(s.name ?? s.nombre ?? s.value ?? s) }));
      }
    } catch (err) {
      console.log('BRG IDENT', String(err));
      if (e.rol) return e;   // si el Apps Script falla, sigue con la identificación anterior
    }
  }
  return { ...e, rol, sucursales, identificado_en: rol ? d.now().toISOString() : null };
}

async function cargarCatalogo(rol: Rol, d: Deps): Promise<{ gestiones: Gestion[]; temas: Tema[] }> {
  const [g, t] = await Promise.all([
    d.db('brg_gestiones?activa=eq.true&select=id,menu,area,nombre,cuando,roles,asunto,pipeline,etapa,prioridad,sla,responsable,aviso,campos&order=orden,id'),
    d.db('brg_conocimiento?activo=eq.true&select=id,area,tema,palabras_clave,respuesta,roles&order=area,id'),
  ]);
  return {
    // Cada rol ve sus gestiones y, en las preguntas con opciones por menú, sólo las suyas.
    gestiones: (g || []).filter((x: Gestion) => (x.roles || []).includes(rol)).map((x: Gestion) => ({
      ...x, campos: x.campos.map((c) => c.opciones_rol?.[rol] ? { ...c, opciones: c.opciones_rol[rol] } : c),
    })),
    temas: (t || []).filter((x: Tema) => !x.roles?.length || x.roles.includes(rol)).map((x: Tema) => ({ ...x, palabras_clave: x.palabras_clave || '' })),
  };
}

type Responsable = { nombre: string; hubspot_owner_id: string | null };
async function responsableDe(clave: string, sucursal: string | null, d: Deps): Promise<Responsable | null> {
  if (clave === 'ejecutiva') {
    const f = sucursal ? (await d.db(`brg_ejecutivas?sucursal=eq.${encodeURIComponent(sucursal)}&select=ejecutiva,hubspot_owner_id`))?.[0] : null;
    return f ? { nombre: f.ejecutiva, hubspot_owner_id: f.hubspot_owner_id || null } : null;
  }
  return (await d.db(`brg_responsables?clave=eq.${encodeURIComponent(clave)}&select=nombre,hubspot_owner_id`))?.[0] || null;
}

async function registrarCaso(c: Caso, ref: string, telefono: string, d: Deps): Promise<string> {
  const resp = await responsableDe(c.gestion.responsable, c.sucursal, d).catch(() => null);
  c = { ...c, descripcion: descripcionTicket(c.gestion, c.datos, c.adjuntos, resp?.nombre) };
  const propiedades = propiedadesTicket(c.gestion, c.datos, c.descripcion, telefono, resp?.hubspot_owner_id);
  const llave = await sha(JSON.stringify([ref, c.gestion.id, c.datos, c.adjuntos.map((a) => a.url)]));
  const previo = await d.db(`brg_casos?idempotencia=eq.${llave}&select=id,numero,estado`);
  if (previo?.[0]?.numero) return `Esa gestión ya estaba cargada con el número *${previo[0].numero}*.`;
  const [fila] = await d.db('brg_casos?on_conflict=idempotencia', {
    method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=representation' },
    body: JSON.stringify({ contact_ref: ref, telefono, gestion: c.gestion.id, sucursal: c.sucursal, asunto: c.gestion.asunto,
      pipeline: c.gestion.pipeline, etapa: c.gestion.etapa, descripcion: c.descripcion, datos: c.datos, adjuntos: c.adjuntos,
      propiedades, estado: 'pendiente', idempotencia: llave }),
  }) || [];
  if (!fila) return 'Esa gestión ya se está cargando. En un momento te confirmo el número.';
  if (!d.hubspotReal()) {
    const numero = `BRG-${fila.id}`;
    await d.db(`brg_casos?id=eq.${fila.id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ estado: 'simulado', numero }) });
    return `¡Listo! Registré tu gestión con el número *${numero}*.\n(Modo prueba: todavía no se envía a HubSpot.)`;
  }
  try {
    const r = await d.hubspot('/crm/v3/objects/tickets', { method: 'POST', body: JSON.stringify({ properties: propiedades }) });
    const numero = String(r?.properties?.hs_ticket_id || r?.id || '');
    if (!r?.id) throw new Error('HUBSPOT_SIN_ID');
    await d.db(`brg_casos?id=eq.${fila.id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ estado: 'enviado', numero, hubspot_id: String(r.id) }) });
    return `¡Listo! Generamos el ticket número *${numero}*.\nLo vamos a revisar y te responderemos a la brevedad.`;
  } catch (err) {
    console.log('BRG HUBSPOT', String(err));
    const numero = `BRG-${fila.id}`;
    await d.db(`brg_casos?id=eq.${fila.id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ estado: 'error_envio', numero, error: String(err).slice(0, 300) }) });
    return `Registré tu gestión con el número *${numero}*, pero el sistema de tickets no respondió. El equipo la va a cargar a mano y te avisamos.`;
  }
}

const fecha = (v?: string) => v ? new Date(v).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'America/Argentina/Buenos_Aires' }) : '-';

async function consultarTicket(numero: string, telefono: string, d: Deps): Promise<string> {
  const n = numero.replace(/\D/g, '');
  const filas = await d.db(`brg_casos?telefono=eq.${telefono}&or=(numero.eq.${n},numero.eq.BRG-${n})&select=id,numero,asunto,estado,hubspot_id,creado&limit=1`);
  const c = filas?.[0];
  if (!c) return 'No encuentro un ticket con ese número cargado desde tu WhatsApp. Revisá el número o pedí hablar con tu ejecutiva.';
  let texto = `🎫 *Ticket ${c.numero}*\n📝 ${c.asunto}\n📅 Creado: ${fecha(c.creado)}`;
  if (c.hubspot_id && d.hubspotReal()) {
    try {
      const r = await d.hubspot(`/crm/v3/objects/tickets/${c.hubspot_id}?properties=hs_lastmodifieddate,hs_pipeline_stage,closed_date`);
      texto += `\n🔄 Última modificación: ${fecha(r?.properties?.hs_lastmodifieddate)}`;
      if (r?.properties?.closed_date) texto += `\n✅ Cerrado: ${fecha(r.properties.closed_date)}`;
    } catch (err) { console.log('BRG HUBSPOT GET', String(err)); }
  } else if (c.estado === 'simulado') texto += '\n(Modo prueba: registrado, sin enviar a HubSpot.)';
  return texto;
}

// Horario de atención de ejecutivas y Administración (por defecto lunes a viernes de 8 a 17, hora argentina).
export function enHorario(now: Date, conf = Deno.env.get('BRG_HORARIO') || '1-5 08:00-17:00') {
  const m = conf.match(/^(\d)-(\d) (\d\d):(\d\d)-(\d\d):(\d\d)$/);
  if (!m) return true;
  const ar = hoyAR(now), dia = ar.getUTCDay() || 7, min = ar.getUTCHours() * 60 + ar.getUTCMinutes();
  return dia >= Number(m[1]) && dia <= Number(m[2]) && min >= Number(m[3]) * 60 + Number(m[4]) && min < Number(m[5]) * 60 + Number(m[6]);
}

async function resolverDerivacion(r: Salida, d: Deps): Promise<Salida> {
  if (!r.derivacion) return r;
  const { destino, sucursal } = r.derivacion;
  const conf = (await d.db(`brg_responsables?clave=eq.${destino === 'administracion' ? 'administracion' : 'ejecutiva'}&select=nombre,cola,mensaje_fuera_horario`))?.[0];
  if (!enHorario(d.now())) {
    const texto = conf?.mensaje_fuera_horario || 'En este momento no hay nadie disponible. Podés escribir mañana de 8 a 17 h, o contame tu pedido y lo cargo como ticket.';
    return { salida: 'RESPONDER', respuesta: texto, estado: r.estado, evento: `derivar:${destino}:fuera_de_horario` };
  }
  if (destino === 'administracion') return { ...r, cola: conf?.cola || 'administracion', respuesta: `Te estoy derivando con ${conf?.nombre || 'Administración'}. Aguardá un momento, por favor 🙏` };
  if (destino !== 'ejecutiva') return { ...r, cola: 'general' };
  const fila = sucursal ? (await d.db(`brg_ejecutivas?sucursal=eq.${encodeURIComponent(sucursal)}&select=ejecutiva,cola`))?.[0] : null;
  if (!fila) return { ...r, cola: 'general', nota: `${r.nota || ''} · sin ejecutiva asignada` };
  return { ...r, cola: fila.cola, respuesta: `Te estoy derivando con ${fila.ejecutiva}, que atiende tu sucursal. Aguardá un momento, por favor 🙏`, nota: `${r.nota || ''} · ejecutiva ${fila.ejecutiva}` };
}

export async function atender(body: any, d: Deps = DEPS): Promise<Salida & { ignorar?: boolean }> {
  const telefono = String(body.contact_id || '').replace(/\D/g, '');
  const testers = (Deno.env.get('BRG_TESTERS') || '').split(',').map(clave10).filter(Boolean);
  if (testers.length && !testers.includes(clave10(telefono))) {
    console.log('BRG: contacto no habilitado, termina en ' + telefono.slice(-4));
    return { salida: 'IGNORAR', respuesta: '', estado: estadoInicial(), ignorar: true };
  }
  const ref = await sha('brg-contact-v1:' + telefono);
  const filas = await d.db(`brg_sesiones?contact_ref=eq.${ref}&select=*`);
  const sesion: Sesion = filas?.[0] || { contact_ref: ref, estado: estadoInicial(), ultimo_id: null, ultima_respuesta: null };
  if (body.message_id && sesion.ultimo_id === body.message_id && sesion.ultima_respuesta) return sesion.ultima_respuesta;

  const guardar = (estado: Estado, salida: any) => d.db('brg_sesiones?on_conflict=contact_ref', {
    method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({ contact_ref: ref, estado, ultimo_id: body.message_id || null, ultima_respuesta: salida, updated_at: d.now().toISOString() }),
  });

  const estado = await identificar({ ...estadoInicial(), ...sesion.estado }, telefono, d);
  if (!estado.rol) {
    const r: Salida = { salida: 'DERIVAR', estado, cola: 'general', nota: 'Contacto no registrado en la base de Brugali',
      respuesta: 'Tu número no está registrado en nuestras bases. Te paso con una persona del equipo 🙏' };
    await guardar(estado, r);
    return r;
  }

  const texto = String(body.text || '').slice(0, 2000);
  const att: { type: string; url: string }[] = Array.isArray(body.attachments) ? body.attachments : [];
  const adjuntos: Adjunto[] = att.filter((a) => a && typeof a.url === 'string' && a.url.startsWith('https://')).slice(0, 3).map((a) => ({ tipo: a.type, url: a.url }));
  const media: Media[] = [];
  for (const a of att.filter((x) => x.type === 'audio').slice(0, 1)) {
    const m = await d.descargar(a);
    if (typeof m === 'string') console.log('BRG MEDIA', m); else media.push(m);
  }

  const { gestiones, temas } = await cargarCatalogo(estado.rol, d);
  const actual = estado.gestion ? gestiones.find((g) => g.id === estado.gestion) || null : null;
  const hoy = hoyAR(d.now());
  let lectura: Lectura;
  try {
    lectura = await d.leer(systemPrompt({
      rol: estado.rol, hoy: hoy.toISOString().slice(0, 10), temas, gestiones, gestion_actual: actual,
      campo_pedido: actual?.campos.find((c) => c.id === estado.pedido) || null, confirmando: estado.flujo === 'confirmar',
    }), texto || (adjuntos.length ? '(mandó un archivo)' : ''), media);
  } catch (err) {
    console.log('BRG IA', String(err));
    const r: Salida = { salida: 'RESPONDER', respuesta: 'Disculpá, tuve un problema para procesar tu mensaje. ¿Me lo repetís?', estado };
    return r;
  }
  const textoEfectivo = texto || lectura.transcripcion || '';
  const producto = async (codigo: string) => {
    try {
      const r = await d.appsScript({ api: 'buscarProducto', codProducto: codigo });
      return r?.code == 200 && r.data ? String(r.data.descripcion || codigo) : null;
    } catch (err) { console.log('BRG PRODUCTO', String(err)); return null; }
  };

  let r = await turno(estado, lectura, { texto: textoEfectivo, adjuntos, gestiones, temas, hoy, producto });
  if (r.caso) r = { ...r, respuesta: await registrarCaso(r.caso, ref, telefono, d), caso: undefined };
  if (r.consulta_ticket) r = { ...r, respuesta: await consultarTicket(r.consulta_ticket, telefono, d), consulta_ticket: undefined };
  r = await resolverDerivacion(r, d);

  const salida = { salida: r.salida, respuesta: r.respuesta, estado: r.estado, nota: r.nota, cola: r.cola };
  await guardar(r.estado, salida);
  if (r.evento) {
    await d.db('brg_eventos', { method: 'POST', headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ contact_ref: ref, rol: estado.rol, evento: r.evento, intencion: lectura.intencion }) }).catch((err: unknown) => console.log('BRG EVENTO', String(err)));
  }
  return salida;
}

if (import.meta.main) Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'METODO' });
  if (!igual(req.headers.get('X-BRG-Integration') || '', Deno.env.get('BRG_INTEGRATION_TOKEN') || '')) return json(401, { error: 'NO_AUTORIZADO' });
  let body: any;
  try { body = await req.json(); } catch { return json(400, { error: 'JSON' }); }
  if (!body || typeof body.contact_id !== 'string') return json(400, { error: 'CONTACTO' });
  try {
    const r = await atender(body);
    if (r.ignorar) return json(200, { ok: true, salida: 'IGNORAR', respuesta: '' });
    return json(200, { ok: true, salida: r.salida, respuesta: r.respuesta, nota: r.nota || '', cola: r.cola || '' });
  } catch (e) {
    console.log('BRG ERROR', String(e));
    return json(200, { ok: false, salida: 'RESPONDER', respuesta: 'Disculpá, tuve un problema técnico. Probá de nuevo en un momento 🙏' });
  }
});
