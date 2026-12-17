function assert(v: unknown, m = 'assert'): asserts v { if (!v) throw new Error(m); }
const assertEquals = (a: unknown, b: unknown) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`esperado ${JSON.stringify(b)}, obtenido ${JSON.stringify(a)}`); };
const assertMatch = (s: string, r: RegExp) => { if (!r.test(s)) throw new Error(`no coincide ${r}: ${s}`); };
import type { Lectura } from '../supabase/functions/brg-bot/ai.ts';
import { TXT, turno, type Contexto } from '../supabase/functions/brg-bot/brain.ts';
import { atender, enHorario, type Deps } from '../supabase/functions/brg-bot/index.ts';
import { parseFecha, validar } from '../supabase/functions/brg-bot/reglas.ts';
import { GESTIONES } from '../supabase/functions/brg-bot/semilla.ts';
import { estadoInicial, type Estado, type Rol } from '../supabase/functions/brg-bot/tipos.ts';

const HOY = new Date('2026-12-17T14:00:00Z');          // jueves 11:00 en Argentina
const NOCHE = new Date('2026-12-17T23:30:00Z');        // jueves 20:30 en Argentina
const base = (sucursales = [{ id: '12', nombre: '12' }], rol: Rol = 'Franquiciados'): Estado => ({ ...estadoInicial(), rol, sucursales, identificado_en: HOY.toISOString() });
const delRol = (rol: Rol) => GESTIONES.filter((g) => g.roles.includes(rol)).map((g) => ({ ...g, campos: g.campos.map((c) => c.opciones_rol?.[rol] ? { ...c, opciones: c.opciones_rol[rol] } : c) }));
const ctx = (texto: string, extra: Partial<Contexto> = {}): Contexto => ({
  texto, adjuntos: [], gestiones: delRol('Franquiciados'), temas: [], hoy: HOY,
  producto: async (c) => c === 'LAB12345' ? 'SALMON TROUT' : null, ...extra,
});
const L = (x: Partial<Lectura>): Lectura => ({ intencion: 'respuesta', ...x });
const FOTO = { tipo: 'image', url: 'https://storage.googleapis.com/x/remito.jpg' };

Deno.test('catálogo: 28 gestiones, menús de franquiciado y de local', () => {
  assertEquals(GESTIONES.length, 28);
  assertEquals([...new Set(delRol('Franquiciados').map((g) => g.menu))].length, 3);   // el 4.º menú (contactar) no genera ticket
  assertEquals([...new Set(delRol('Colaborador').map((g) => g.menu))], ['Reclamos y solicitudes', 'Portal']);
  assert(!delRol('Colaborador').some((g) => ['mkt_error_redes', 'portal_gestion_pago', 'adm_compromiso_pago'].includes(g.id)));
  const ids = new Set<string>();
  for (const g of GESTIONES) { assert(!ids.has(g.id), 'id repetido ' + g.id); ids.add(g.id); assert(g.campos[0].tipo === 'sucursal', 'sin sucursal ' + g.id); }
});

Deno.test('problema de entrega: pide los datos del Excel en orden y va a Logística con prioridad media', async () => {
  let r = await turno(base(), L({ intencion: 'gestion', gestion_id: 'mer_entrega' }), ctx('me faltó mercadería'));
  assertMatch(r.respuesta, /código del producto/);
  assertEquals(r.estado.datos.sucursal, '12');            // una sola sucursal: se completa sola
  r = await turno(r.estado, L({}), ctx('123'));
  assertMatch(r.respuesta, /8 caracteres/);
  r = await turno(r.estado, L({}), ctx('LZZ99999'));
  assertMatch(r.respuesta, /No encontré ese código/);
  r = await turno(r.estado, L({}), ctx('lab12345'));
  assertMatch(r.respuesta, /cantidad o peso/);
  r = await turno(r.estado, L({}), ctx('2 kg'));
  r = await turno(r.estado, L({}), ctx('vino menos salmón'));
  assertMatch(r.respuesta, /facturado/);
  r = await turno(r.estado, L({ campos: [{ id: 'facturado', valor: 'si' }] }), ctx('si'));
  r = await turno(r.estado, L({}), ctx('A-0001-123'));
  assertMatch(r.respuesta, /remito/);
  r = await turno(r.estado, L({}), ctx('ahí va'));
  assertEquals(r.respuesta.split('\n')[0], TXT.faltaArchivo);
  r = await turno(r.estado, L({}), ctx('', { adjuntos: [FOTO] }));
  assertMatch(r.respuesta, /próximo pedido/);
  r = await turno(r.estado, L({}), ctx('no'));
  assertMatch(r.respuesta, /Te resumo/);
  assertMatch(r.respuesta, /LAB12345 \(SALMON TROUT\)/);
  r = await turno(r.estado, L({ afirma: true }), ctx('sí'));
  assert(r.caso);
  assertEquals([r.caso.gestion.pipeline, r.caso.gestion.prioridad, r.caso.gestion.sla, r.caso.gestion.responsable], ['779395653', 'MEDIA', '48 hs', 'logistica']);
  assertMatch(r.caso.descripcion, /Adjunto 1: https:\/\/storage/);
  assertMatch(r.caso.descripcion, /Prioridad: MEDIA · Resolución esperada: 48 hs/);
  assertEquals(r.estado.flujo, null);
});

Deno.test('cada gestión va a su embudo: calidad, marketing, operaciones, administración', () => {
  const p = (id: string) => GESTIONES.find((x) => x.id === id)!;
  assertEquals([p('cal_falla').pipeline, p('cal_falla').responsable], ['811636614', 'calidad_falla']);
  assertEquals([p('cal_estado').pipeline, p('cal_estado').responsable], ['811636614', 'calidad_estado']);
  assertEquals(p('mkt_error_tv').pipeline, '779098922');
  assertEquals([p('op_revisar_ticket').pipeline, p('op_revisar_ticket').responsable], ['779095400', 'ejecutiva']);
  assertEquals([p('adm_compromiso_pago').pipeline, p('adm_compromiso_pago').prioridad], ['779123273', 'ALTA']);
});

Deno.test('la plataforma ofrece Pedix al franquiciado y Canal propio al local', async () => {
  const f = await turno(base(), L({ intencion: 'gestion', gestion_id: 'sis_error_precio' }), ctx('precio mal'));
  assertMatch(f.respuesta, /Thinkion \/ PedidosYa \/ Pedix/);
  const c = await turno(base(undefined, 'Colaborador'), L({ intencion: 'gestion', gestion_id: 'sis_error_precio' }), ctx('precio mal', { gestiones: delRol('Colaborador') }));
  assertMatch(c.respuesta, /Thinkion \/ PedidosYa \/ Canal propio/);
});

Deno.test('toma los datos que el usuario ya dio en el primer mensaje', async () => {
  const r = await turno(base([{ id: '12', nombre: '12' }, { id: '29', nombre: '29' }]),
    L({ intencion: 'gestion', gestion_id: 'mkt_carteleria', campos: [{ id: 'sucursal', valor: '29' }, { id: 'tipo', valor: 'cartel de QR' }] }),
    ctx('quiero un cartel de QR para la 29'));
  assertEquals([r.estado.datos.sucursal, r.estado.datos.tipo], ['29', 'cartel de QR']);
  assertMatch(r.respuesta, /Dónde lo querés colocar/);
});

Deno.test('sucursal ajena: explica cuáles son las suyas', async () => {
  let r = await turno(base([{ id: '12', nombre: '12' }, { id: '29', nombre: '29' }]), L({ intencion: 'gestion', gestion_id: 'bi_nueva_info' }), ctx('quiero sumar info al BI'));
  assertMatch(r.respuesta, /id de sucursal.*12, 29/);
  r = await turno(r.estado, L({}), ctx('5'));
  assertMatch(r.respuesta, /no figura entre las tuyas/);
  r = await turno(r.estado, L({}), ctx('la 29'));
  assertEquals(r.estado.datos.sucursal, '29');
});

Deno.test('solicitud de mercadería sin pedido en el portal: corta con el aviso', async () => {
  let r = await turno(base(), L({ intencion: 'gestion', gestion_id: 'mer_solicitud' }), ctx('necesito un refuerzo'));
  assertMatch(r.respuesta, /Hiciste tu pedido en el portal/);
  r = await turno(r.estado, L({}), ctx('no'));
  assertMatch(r.respuesta, /Primero cargá el pedido en el portal/);
  assertEquals(r.estado.flujo, null);
});

Deno.test('adjuntos opcionales: "listo" cierra y pasa al resumen', async () => {
  let r = await turno(base(), L({ intencion: 'gestion', gestion_id: 'op_ticket_ejecutiva' }), ctx('quiero dejarle algo a mi ejecutiva'));
  r = await turno(r.estado, L({}), ctx('necesito revisar el pedido de la semana'));
  assertMatch(r.respuesta, /fotos o archivos/);
  r = await turno(r.estado, L({ termino_adjuntos: true }), ctx('listo'));
  assertMatch(r.respuesta, /Te resumo/);
});

Deno.test('menú: el saludo muestra 4 opciones al franquiciado y se navega con números', async () => {
  let r = await turno(base(), L({ intencion: 'saludo' }), ctx('hola'));
  assertMatch(r.respuesta, /1\. Reclamos y solicitudes[\s\S]*4\. Contactar a un representante/);
  r = await turno(r.estado, L({ intencion: 'otra' }), ctx('1'));
  assertMatch(r.respuesta, /1\. Sistemas\n2\. Mercadería\n3\. Marketing/);
  r = await turno(r.estado, L({ intencion: 'otra' }), ctx('2'));
  assertMatch(r.respuesta, /3\. Problema de entrega/);
  r = await turno(r.estado, L({ intencion: 'otra' }), ctx('3'));
  assertEquals(r.estado.gestion, 'mer_entrega');
  const c = await turno(base(), L({ intencion: 'menu' }), ctx('menu'));
  const h = await turno(c.estado, L({ intencion: 'otra' }), ctx('4'));
  assertEquals(h.respuesta, TXT.elegirContacto);
  const d = await turno(h.estado, L({ intencion: 'otra' }), ctx('2'));
  assertEquals(d.derivacion?.destino, 'administracion');
});

Deno.test('menú del local: 2 opciones y sin contacto con representantes', async () => {
  const r = await turno(base(undefined, 'Colaborador'), L({ intencion: 'saludo' }), ctx('hola', { gestiones: delRol('Colaborador') }));
  assertMatch(r.respuesta, /1\. Reclamos y solicitudes[\s\S]*2\. Portal/);
  assert(!/Contactar/.test(r.respuesta));
  const h = await turno(base(undefined, 'Colaborador'), L({ intencion: 'humano', destino_humano: 'ejecutiva' }), ctx('quiero hablar con alguien', { gestiones: delRol('Colaborador') }));
  assertEquals([h.salida, h.respuesta], ['RESPONDER', TXT.colabSinContacto]);
});

Deno.test('consultas de contenido: aclara que el canal es sólo para tickets', async () => {
  const r = await turno(base(), L({ intencion: 'consulta' }), ctx('cómo es la receta del arroz?'));
  assertMatch(r.respuesta, /no tengo información para consultar/);
  assertMatch(r.respuesta, /1\. Reclamos y solicitudes/);
});

Deno.test('hablar con la ejecutiva: con varias sucursales, primero pregunta cuál', async () => {
  let r = await turno(base([{ id: '12', nombre: '12' }, { id: '29', nombre: '29' }]), L({ intencion: 'humano', destino_humano: 'ejecutiva' }), ctx('quiero hablar con mi ejecutiva'));
  assertEquals(r.respuesta, TXT.pedirSucursalDerivar);
  r = await turno(r.estado, L({}), ctx('29'));
  assertEquals([r.salida, r.derivacion], ['DERIVAR', { destino: 'ejecutiva', sucursal: '29' }]);
});

Deno.test('candidatos numerados: el usuario elige con un número', async () => {
  let r = await turno(base(), L({ intencion: 'gestion', gestion_candidatos: ['sis_error_precio', 'sis_problema_menu'] }), ctx('tengo un problema con un producto'));
  assertMatch(r.respuesta, /1\. Error de precios en producto\n2\. Problemas con el menú/);
  r = await turno(r.estado, L({ intencion: 'otra' }), ctx('2'));
  assertEquals(r.estado.gestion, 'sis_problema_menu');
});

Deno.test('fuera de alcance usa texto fijo', async () => {
  assertEquals((await turno(base(), L({ intencion: 'otra', fuera_de_alcance: true }), ctx('quién gana el partido?'))).respuesta, TXT.fuera);
});

Deno.test('validaciones de fecha, número, opción y horario', () => {
  assertEquals(parseFecha('5/12', HOY), '05/12/2026');
  assertEquals(parseFecha('31/02/2026', HOY), null);
  assertEquals(validar({ id: 'monto', etiqueta: '', pregunta: '', tipo: 'entero' }, '$ 150.000', { sucursales: [] }, HOY), { ok: true, valor: '150000' });
  assertEquals(validar({ id: 'm', etiqueta: '', pregunta: '', tipo: 'opcion', opciones: ['Deposito', 'Encomienda'] }, 'depósito', { sucursales: [] }, HOY), { ok: true, valor: 'Deposito' });
  assertEquals([enHorario(HOY), enHorario(NOCHE), enHorario(new Date('2026-12-19T14:00:00Z'))], [true, false, false]);
});

// ───── Servidor completo con dependencias falsas
function falso(lecturas: Lectura[], opciones: { tablas?: Record<string, any[]>; now?: Date } = {}) {
  const t: Record<string, any[]> = {
    brg_sesiones: [], brg_casos: [], brg_eventos: [],
    brg_ejecutivas: [{ sucursal: '12', ejecutiva: 'Ejecutiva Prueba', cola: 'ejecutiva_a', hubspot_owner_id: '111' }],
    brg_responsables: [
      { clave: 'sistemas', nombre: 'Responsable Sistemas', hubspot_owner_id: '222' },
      { clave: 'administracion', nombre: 'Administración', cola: 'administracion', mensaje_fuera_horario: 'Administración atiende de 8 a 17 h.' },
      { clave: 'ejecutiva', nombre: 'Ejecutiva', mensaje_fuera_horario: 'Tu ejecutiva no está disponible. Escribile mañana de 8 a 17 h.' },
      ...(opciones.tablas?.brg_responsables || []),
    ],
    brg_contactos_prueba: [
      { telefono: '1122334455', rol: 'Colaborador', sucursales: [{ id: '12', nombre: '12' }], activo: true },
      { telefono: '1199998888', rol: 'Franquiciados', sucursales: [{ id: '12', nombre: '12' }], activo: true },
    ],
    brg_gestiones: GESTIONES.map((g, i) => ({ ...g, activa: true, orden: i })), brg_conocimiento: [],
  };
  const seq: Record<string, number> = {};
  const db = async (path: string, init: RequestInit = {}) => {
    const tabla = path.split('?')[0];
    const filtros = [...new URLSearchParams(path.split('?')[1] || '')].filter(([k]) => !['select', 'order', 'on_conflict', 'limit', 'or'].includes(k));
    const coincide = (f: any) => filtros.every(([k, v]) => String(f[k]) === v.replace(/^eq\./, ''));
    if (!init.method) return t[tabla].filter(coincide);
    const body = JSON.parse(String(init.body));
    if (init.method === 'PATCH') { t[tabla].filter(coincide).forEach((f) => Object.assign(f, body)); return null; }
    if (tabla === 'brg_sesiones') { t.brg_sesiones = t.brg_sesiones.filter((f) => f.contact_ref !== body.contact_ref).concat(body); return null; }
    if (tabla === 'brg_casos' && t.brg_casos.some((f) => f.idempotencia === body.idempotencia)) return [];
    const fila = { id: (seq[tabla] = (seq[tabla] || 0) + 1), creado: HOY.toISOString(), ...body };
    t[tabla].push(fila);
    return [fila];
  };
  const deps: Deps = {
    db, leer: async () => lecturas.shift() || { intencion: 'otra' }, descargar: async () => 'TIPO',
    appsScript: async (p) => p.api === 'buscarProducto' ? { code: 200, data: { descripcion: 'X' } } : { code: 404 },
    hubspot: async () => { throw new Error('no debería llamarse en modo sombra'); }, hubspotReal: () => false, now: () => opciones.now || HOY,
  };
  return { t, deps };
}
const COLAB = '5491122334455', FRANQ = '5491199998888';

Deno.test('servidor: caso en modo sombra con prioridad y responsable, y consulta de su ticket', async () => {
  const { t, deps } = falso([
    { intencion: 'gestion', gestion_id: 'bi_nueva_info' },
    { intencion: 'respuesta' },
    { intencion: 'respuesta', afirma: true },
    { intencion: 'estado_ticket', ticket_numero: '1' },
  ], { tablas: { brg_responsables: [{ clave: 'bi', nombre: 'Responsable BI', hubspot_owner_id: '333' }] } });
  const msg = (id: string, text: string) => atender({ contact_id: COLAB, message_id: id, text }, deps);
  let r = await msg('m1', 'quiero sumar algo al BI');
  assertMatch(r.respuesta, /Qué información/);
  r = await msg('m2', 'ventas por hora');
  r = await msg('m3', 'sí');
  assertMatch(r.respuesta, /BRG-1/);
  const c = t.brg_casos[0];
  assertEquals([c.estado, c.propiedades.hs_pipeline, c.propiedades.hs_ticket_priority, c.propiedades.hubspot_owner_id, c.propiedades.id_sucursal], ['simulado', '778101333', 'LOW', '333', '12']);
  assertMatch(c.descripcion, /Responsable: Responsable BI/);
  r = await msg('m4', 'cómo va el 1?');
  assertMatch(r.respuesta, /Ticket BRG-1/);
  assertEquals((await msg('m4', 'cómo va el 1?')).respuesta, r.respuesta);   // mismo message_id: misma respuesta
});

Deno.test('servidor: la ejecutiva como responsable sale de la sucursal', async () => {
  const { t, deps } = falso([{ intencion: 'gestion', gestion_id: 'op_propuesta_mejora', campos: [{ id: 'propuesta', valor: 'sumar más cajas' }] }, { intencion: 'respuesta', termino_adjuntos: true }, { intencion: 'respuesta', afirma: true }]);
  await atender({ contact_id: FRANQ, message_id: 'p1', text: 'propongo sumar más cajas' }, deps);
  await atender({ contact_id: FRANQ, message_id: 'p2', text: 'listo' }, deps);
  await atender({ contact_id: FRANQ, message_id: 'p3', text: 'sí' }, deps);
  assertEquals(t.brg_casos[0].propiedades.hubspot_owner_id, '111');
  assertMatch(t.brg_casos[0].descripcion, /Responsable: Ejecutiva Prueba/);
});

Deno.test('servidor: un colaborador no ve las gestiones de franquiciado', async () => {
  const { deps } = falso([{ intencion: 'gestion', gestion_id: 'adm_compromiso_pago' }]);
  const r = await atender({ contact_id: COLAB, message_id: 'a1', text: 'compromiso de pago' }, deps);
  assertEquals(r.respuesta, TXT.queGestion);
});

Deno.test('servidor: número desconocido se deriva a una persona', async () => {
  const { deps } = falso([]);
  const r = await atender({ contact_id: '5490000000000', message_id: 'x1', text: 'hola' }, deps);
  assertEquals([r.salida, r.cola], ['DERIVAR', 'general']);
});

Deno.test('servidor: en horario deriva con la ejecutiva; fuera de horario avisa', async () => {
  const dia = falso([{ intencion: 'humano', destino_humano: 'ejecutiva' }]);
  const r = await atender({ contact_id: FRANQ, message_id: 'e1', text: 'quiero hablar con mi ejecutiva' }, dia.deps);
  assertEquals([r.salida, r.cola], ['DERIVAR', 'ejecutiva_a']);
  assertMatch(r.respuesta, /Ejecutiva Prueba/);
  const noche = falso([{ intencion: 'humano', destino_humano: 'administracion' }], { now: NOCHE });
  const n = await atender({ contact_id: FRANQ, message_id: 'e2', text: 'quiero hablar con administración' }, noche.deps);
  assertEquals([n.salida, n.respuesta], ['RESPONDER', 'Administración atiende de 8 a 17 h.']);
});
