function assert(v: unknown, m = 'assert'): asserts v { if (!v) throw new Error(m); }
const assertEquals = (a: unknown, b: unknown) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`esperado ${JSON.stringify(b)}, obtenido ${JSON.stringify(a)}`); };
const assertMatch = (s: string, r: RegExp) => { if (!r.test(s)) throw new Error(`no coincide ${r}: ${s}`); };
import type { Lectura } from '../supabase/functions/brg-bot/ai.ts';
import { TXT, turno, type Contexto } from '../supabase/functions/brg-bot/brain.ts';
import { atender, type Deps } from '../supabase/functions/brg-bot/index.ts';
import { parseFecha, validar } from '../supabase/functions/brg-bot/reglas.ts';
import { GESTIONES } from '../supabase/functions/brg-bot/semilla.ts';
import { estadoInicial, type Estado, type Tema } from '../supabase/functions/brg-bot/tipos.ts';

const HOY = new Date(Date.UTC(2026, 11, 17));
const TEMAS: Tema[] = [{ id: 'receta_arroz', area: 'Cocina', tema: 'Receta del arroz', palabras_clave: 'arroz, vinagreta', respuesta: 'Arroz: 3 kg, 3 lavados, 2,9 l de agua.', roles: [] }];
const base = (sucursales = [{ id: '12', nombre: '12' }]): Estado => ({ ...estadoInicial(), rol: 'Franquiciados', sucursales, identificado_en: HOY.toISOString() });
const ctx = (texto: string, extra: Partial<Contexto> = {}): Contexto => ({
  texto, adjuntos: [], gestiones: GESTIONES, temas: TEMAS, hoy: HOY,
  producto: async (c) => c === 'LAB12345' ? 'SALMON TROUT' : null, ...extra,
});
const L = (x: Partial<Lectura>): Lectura => ({ intencion: 'respuesta', ...x });

Deno.test('problema en la entrega: pide los datos en orden y termina en el pipeline de Centro de atención', async () => {
  let r = await turno(base(), L({ intencion: 'gestion', gestion_id: 'ca_entrega' }), ctx('me faltó mercadería'));
  assertMatch(r.respuesta, /código del producto/);
  assertEquals(r.estado.datos.sucursal, '12');            // una sola sucursal: se completa sola
  r = await turno(r.estado, L({}), ctx('123'));
  assertMatch(r.respuesta, /8 caracteres/);
  r = await turno(r.estado, L({}), ctx('LZZ99999'));
  assertMatch(r.respuesta, /No encontré ese código/);
  r = await turno(r.estado, L({}), ctx('lab12345'));
  assertEquals(r.estado.datos.producto, 'LAB12345');
  assertMatch(r.respuesta, /cantidad o peso/);
  r = await turno(r.estado, L({}), ctx('2 kg'));
  r = await turno(r.estado, L({}), ctx('vino menos salmón'));
  assertMatch(r.respuesta, /facturado/);
  r = await turno(r.estado, L({ campos: [{ id: 'facturado', valor: 'si' }] }), ctx('si'));
  r = await turno(r.estado, L({}), ctx('A-0001-123'));
  r = await turno(r.estado, L({}), ctx('no'));
  assertMatch(r.respuesta, /remito/);
  r = await turno(r.estado, L({}), ctx('ahí va'));
  assertEquals(r.respuesta.split('\n')[0], TXT.faltaArchivo);
  r = await turno(r.estado, L({}), ctx('', { adjuntos: [{ tipo: 'image', url: 'https://storage.googleapis.com/x/remito.jpg' }] }));
  assertMatch(r.respuesta, /Te resumo/);
  assertMatch(r.respuesta, /LAB12345 \(SALMON TROUT\)/);
  r = await turno(r.estado, L({ afirma: true }), ctx('sí'));
  assert(r.caso);
  assertEquals(r.caso.gestion.pipeline, '779395653');
  assertEquals(r.caso.gestion.asunto, 'Entrega incorrecta');
  assertMatch(r.caso.descripcion, /Adjunto 1: https:\/\/storage/);
  assertEquals(r.estado.flujo, null);
});

Deno.test('falla de producto va al pipeline de Calidad (no a Centro de atención)', () => {
  const g = GESTIONES.find((x) => x.id === 'cal_falla')!;
  assertEquals([g.pipeline, g.asunto], ['811636614', 'Reclamo proveedor']);
  const tv = GESTIONES.find((x) => x.id === 'mkt_tv')!;
  assertEquals([tv.pipeline, tv.asunto], ['779098922', 'MKT-TV']);
});

Deno.test('toma los datos que el usuario ya dio en el primer mensaje', async () => {
  const r = await turno(base([{ id: '12', nombre: '12' }, { id: '29', nombre: '29' }]),
    L({ intencion: 'gestion', gestion_id: 'mkt_carteleria', campos: [{ id: 'sucursal', valor: '29' }, { id: 'tipo', valor: 'cartel de fachada' }] }),
    ctx('quiero un cartel de fachada para la 29'));
  assertEquals(r.estado.datos.sucursal, '29');
  assertEquals(r.estado.datos.tipo, 'cartel de fachada');
  assertMatch(r.respuesta, /Dónde lo querés colocar/);
});

Deno.test('sucursal ajena: explica cuáles son las suyas', async () => {
  let r = await turno(base([{ id: '12', nombre: '12' }, { id: '29', nombre: '29' }]), L({ intencion: 'gestion', gestion_id: 'bi_nueva_info' }), ctx('quiero sumar info al BI'));
  assertMatch(r.respuesta, /id sucursal.*12, 29/);
  r = await turno(r.estado, L({}), ctx('5'));
  assertMatch(r.respuesta, /no figura entre las tuyas/);
  r = await turno(r.estado, L({}), ctx('la 29'));
  assertEquals(r.estado.datos.sucursal, '29');
});

Deno.test('adjuntos opcionales: "listo" cierra y pasa al resumen', async () => {
  let r = await turno(base(), L({ intencion: 'gestion', gestion_id: 'go_ticket' }), ctx('quiero cargar un ticket'));
  r = await turno(r.estado, L({}), ctx('se rompió la heladera del salón'));
  assertMatch(r.respuesta, /fotos o archivos/);
  r = await turno(r.estado, L({ termino_adjuntos: true }), ctx('listo'));
  assertMatch(r.respuesta, /Te resumo/);
});

Deno.test('una consulta en medio de la gestión se responde y se retoma la gestión', async () => {
  let r = await turno(base(), L({ intencion: 'gestion', gestion_id: 'bi_nueva_info' }), ctx('BI'));
  r = await turno(r.estado, L({ intencion: 'consulta', tema_id: 'receta_arroz' }), ctx('y la receta del arroz?'));
  assertMatch(r.respuesta, /Arroz: 3 kg/);
  assertMatch(r.respuesta, /Seguimos con tu gestión: ¿Qué información/);
  assertEquals(r.estado.flujo, 'gestion');
});

Deno.test('hablar con la ejecutiva: con varias sucursales, primero pregunta cuál', async () => {
  let r = await turno(base([{ id: '12', nombre: '12' }, { id: '29', nombre: '29' }]), L({ intencion: 'humano', destino_humano: 'ejecutiva' }), ctx('quiero hablar con mi ejecutiva'));
  assertEquals(r.respuesta, TXT.pedirSucursalDerivar);
  r = await turno(r.estado, L({}), ctx('29'));
  assertEquals(r.salida, 'DERIVAR');
  assertEquals(r.derivacion, { destino: 'ejecutiva', sucursal: '29' });
});

Deno.test('fuera de alcance y saludo usan textos fijos', async () => {
  assertEquals((await turno(base(), L({ intencion: 'otra', fuera_de_alcance: true }), ctx('quién gana el partido?'))).respuesta, TXT.fuera);
  assertEquals((await turno(base(), L({ intencion: 'saludo' }), ctx('hola'))).respuesta, TXT.bienvenida);
});

Deno.test('candidatos numerados: el usuario elige con un número', async () => {
  let r = await turno(base(), L({ intencion: 'gestion', gestion_candidatos: ['peya_error_precio', 'pedix_error_precio'] }), ctx('tengo un precio mal'));
  assertMatch(r.respuesta, /1\. Error de precio en PedidosYa\n2\. Error de precio en Pedix/);
  r = await turno(r.estado, L({ intencion: 'otra' }), ctx('2'));
  assertEquals(r.estado.gestion, 'pedix_error_precio');
});

Deno.test('validaciones de fecha, número y opción', () => {
  assertEquals(parseFecha('5/12', HOY), '05/12/2026');
  assertEquals(parseFecha('2026-12-01', HOY), '01/12/2026');
  assertEquals(parseFecha('31/02/2026', HOY), null);
  assertEquals(parseFecha('ayer', HOY), '16/12/2026');
  const monto = validar({ id: 'monto', etiqueta: 'Monto', pregunta: '', tipo: 'entero' }, '$ 150.000', { sucursales: [] }, HOY);
  assertEquals(monto, { ok: true, valor: '150000' });
  const op = validar({ id: 'm', etiqueta: '', pregunta: '', tipo: 'opcion', opciones: ['Deposito', 'Encomienda'] }, 'depósito', { sucursales: [] }, HOY);
  assertEquals(op, { ok: true, valor: 'Deposito' });
});

// ───── Servidor completo con dependencias falsas
function falso(lecturas: Lectura[], tablas: Record<string, any[]> = {}) {
  const t: Record<string, any[]> = {
    brg_sesiones: [], brg_casos: [], brg_eventos: [], brg_ejecutivas: [{ sucursal: '12', ejecutiva: 'Ejecutiva Prueba', cola: 'ejecutiva_a' }],
    brg_contactos_prueba: [{ telefono: '1122334455', rol: 'Colaborador', sucursales: [{ id: '12', nombre: '12' }], activo: true }],
    brg_gestiones: GESTIONES.map((g) => ({ ...g, activa: true })), brg_conocimiento: TEMAS.map((x) => ({ ...x, activo: true })), ...tablas,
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
    hubspot: async () => { throw new Error('no debería llamarse en modo sombra'); }, hubspotReal: () => false, now: () => HOY,
  };
  return { t, deps };
}

Deno.test('servidor: contacto de prueba, caso en modo sombra y consulta de su ticket', async () => {
  const { t, deps } = falso([
    { intencion: 'gestion', gestion_id: 'bi_nueva_info' },
    { intencion: 'respuesta' },
    { intencion: 'respuesta', afirma: true },
    { intencion: 'estado_ticket', ticket_numero: '1' },
  ]);
  const msg = (id: string, text: string) => atender({ contact_id: '5491122334455', message_id: id, text }, deps);
  let r = await msg('m1', 'quiero sumar algo al BI');
  assertMatch(r.respuesta, /Qué información/);
  r = await msg('m2', 'ventas por hora');
  assertMatch(r.respuesta, /Te resumo/);
  r = await msg('m3', 'sí');
  assertMatch(r.respuesta, /BRG-1/);
  assertEquals(t.brg_casos[0].estado, 'simulado');
  assertEquals(t.brg_casos[0].propiedades.hs_pipeline, '778101333');
  assertEquals(t.brg_casos[0].propiedades.id_sucursal, '12');
  r = await msg('m4', 'cómo va el 1?');
  assertMatch(r.respuesta, /Ticket BRG-1/);
  const repetido = await msg('m4', 'cómo va el 1?');
  assertEquals(repetido.respuesta, r.respuesta);
});

Deno.test('servidor: un colaborador no ve las gestiones de Administración', async () => {
  const { deps } = falso([{ intencion: 'gestion', gestion_id: 'adm_cuenta_bloqueada' }]);
  const r = await atender({ contact_id: '5491122334455', message_id: 'a1', text: 'tengo la cuenta bloqueada' }, deps);
  assertEquals(r.respuesta, TXT.queGestion);
});

Deno.test('servidor: número desconocido se deriva a una persona', async () => {
  const { deps } = falso([]);
  const r = await atender({ contact_id: '5490000000000', message_id: 'x1', text: 'hola' }, deps);
  assertEquals(r.salida, 'DERIVAR');
  assertEquals(r.cola, 'general');
});

Deno.test('servidor: deriva con la ejecutiva de la sucursal', async () => {
  const { deps } = falso([{ intencion: 'humano', destino_humano: 'ejecutiva' }]);
  const r = await atender({ contact_id: '5491122334455', message_id: 'e1', text: 'quiero hablar con mi ejecutiva' }, deps);
  assertEquals([r.salida, r.cola], ['DERIVAR', 'ejecutiva_a']);
  assertMatch(r.respuesta, /Ejecutiva Prueba/);
});
