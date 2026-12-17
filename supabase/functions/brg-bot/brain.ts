// Cerebro de turnos: con la lectura de la IA decide qué responder. Todos los textos son aprobados.
import type { Lectura } from './ai.ts';
import { buscarSucursal, descripcionTicket, faltante, requerido, resumen, validar } from './reglas.ts';
import { MENU_DETALLE, MENUS } from './semilla.ts';
import type { Adjunto, Campo, Estado, Gestion, Rol, Salida, Tema } from './tipos.ts';

export const TXT = {
  hola: '👋 ¡Hola! Soy el asistente virtual de Brugali 🤖',
  fuera: 'Eso no lo puedo resolver por acá. Por este canal cargo reclamos y solicitudes del local.',
  noEntendi: 'No te entendí bien. ¿Me lo contás de otra forma? Por ejemplo: "tengo un faltante en la entrega" o "el precio de un producto está mal en PedidosYa".',
  soloTickets: 'Por este canal no tengo información para consultar: cargo reclamos y solicitudes como tickets para que los resuelva el equipo.',
  colabSinContacto: 'Por este canal puedo cargar tu reclamo o solicitud para que lo vea el equipo. Contame qué necesitás.',
  gracias: '¡De nada! Si necesitás otra cosa, escribime 😊',
  cancelado: 'Listo, cancelé la gestión. ¿En qué más te ayudo?',
  queGestion: '¿Qué querés gestionar? Contame el problema o el pedido con tus palabras.',
  pedirTicket: 'Para ver en qué instancia está tu ticket, decime el número.',
  confirmar: '¿Lo cargo? (sí / no)',
  corregir: 'Decime qué dato querés cambiar, o escribí "cancelar".',
  derivando: 'Te estoy derivando con una persona del equipo. Aguardá un momento, por favor 🙏',
  pedirSucursalDerivar: '¿De qué sucursal me escribís? Así te paso con la ejecutiva que la atiende.',
  elegirContacto: '¿Con quién querés hablar?\n1. Tu ejecutiva\n2. Administración',
  faltaArchivo: 'Necesito que me mandes el archivo (foto o PDF).',
  productoNoEncontrado: 'No encontré ese código de producto. Revisalo e intentá de nuevo.',
};

export type Contexto = {
  texto: string;
  adjuntos: Adjunto[];
  gestiones: Gestion[];       // ya filtradas por el rol del contacto
  temas: Tema[];              // ya filtrados por el rol del contacto
  hoy: Date;
  producto: (codigo: string) => Promise<string | null>;   // descripción si existe
};

const clon = (e: Estado): Estado => JSON.parse(JSON.stringify(e));

// Menú principal numerado según el rol (franquiciado o encargado: 4 opciones; local: 2).
export function menuPrincipal(e: Estado, saludo = true): { texto: string; opciones: string[] } {
  const menus = MENUS[(e.rol || 'Colaborador') as Rol];
  return {
    texto: `${saludo ? TXT.hola + '\n' : ''}Contame con tus palabras qué necesitás, o elegí una opción:\n${menus.map((m, i) => `${i + 1}. ${m} (${MENU_DETALLE[m]})`).join('\n')}`,
    opciones: menus.map((m) => `m:${m}`),
  };
}
function lista(titulo: string, items: { id: string; nombre: string }[]) {
  return { texto: `${titulo}\n${items.map((x, i) => `${i + 1}. ${x.nombre}`).join('\n')}`, opciones: items.map((x) => x.id) };
}
const mostrarMenu = (e: Estado, saludo = true, prefijo = ''): Salida => {
  const m = menuPrincipal(e, saludo);
  e.candidatos = m.opciones;
  return { salida: 'RESPONDER', respuesta: prefijo + m.texto, estado: e, evento: 'menu' };
};
const responder = (e: Estado, respuesta: string, extra: Partial<Salida> = {}): Salida => ({ salida: 'RESPONDER', respuesta, estado: e, ...extra });
const NO_MAS = /^(no|listo|nada|ninguna?|ya( est[aá])?|finalizar|termin[eé]|sin m[aá]s|eso es todo|no gracias)\b/i;

function limpiarGestion(e: Estado) {
  e.flujo = null; e.gestion = null; e.datos = {}; e.adjuntos = []; e.pedido = null; e.intentos = 0;
}

function pregunta(e: Estado, c: Campo): string {
  if (c.tipo === 'sucursal' && e.sucursales.length > 1) {
    return `${c.pregunta} (las tuyas: ${e.sucursales.map((s) => s.id === s.nombre ? s.id : `${s.id} ${s.nombre}`).join(', ')})`;
  }
  if (c.tipo === 'opcion' && c.opciones?.length) return `${c.pregunta}\nOpciones: ${c.opciones.join(' / ')}`;
  if (c.tipo === 'adjuntos' && e.adjuntos.length) return `Recibí ${e.adjuntos.length} archivo${e.adjuntos.length > 1 ? 's' : ''}. ¿Querés mandar otro? Si no, escribí "listo".`;
  if (c.tipo === 'adjunto' || c.tipo === 'adjuntos') return c.pregunta;
  if (c.requerido === false) return `${c.pregunta} (si no, escribí "no")`;
  return c.pregunta;
}

async function revisar(c: Campo, valor: string, e: Estado, ctx: Contexto) {
  const v = validar(c, valor, e, ctx.hoy);
  if (!v.ok || c.tipo !== 'producto') return v;
  const desc = await ctx.producto(v.valor);
  if (!desc) return { ok: false as const, motivo: TXT.productoNoEncontrado };
  e.datos.producto_desc = desc;
  return v;
}

// Suma los datos del mensaje a la gestión en curso y pide el siguiente.
async function continuar(e: Estado, g: Gestion, L: Lectura, ctx: Contexto, inicio = false, prefijo = ''): Promise<Salida> {
  const pedido = inicio ? null : g.campos.find((c) => c.id === e.pedido) || null;
  let error: string | null = null;

  if (ctx.adjuntos.length && g.campos.some((c) => c.tipo === 'adjunto' || c.tipo === 'adjuntos')) {
    for (const a of ctx.adjuntos) if (e.adjuntos.length < 3 && !e.adjuntos.some((x) => x.url === a.url)) e.adjuntos.push(a);
  }
  for (const { id, valor } of L.campos || []) {
    const c = g.campos.find((x) => x.id === id);
    if (!c || c.tipo === 'adjunto' || c.tipo === 'adjuntos' || !String(valor || '').trim()) continue;
    if (c.tipo === 'sucursal' && e.datos.sucursal && !pedido) continue;
    const v = await revisar(c, valor, e, ctx);
    if (v.ok) e.datos[c.id] = v.valor;
    else if (c === pedido) error = v.motivo;
  }
  const corte = (): Salida | null => {
    const c = g.campos.find((x) => x.requisito && e.datos[x.id] !== undefined && e.datos[x.id] !== x.requisito);
    if (!c) return null;
    limpiarGestion(e);
    return responder(e, `${prefijo}${c.si_no || TXT.cancelado}`, { evento: `gestion:${g.id}:requisito` });
  };
  if (pedido && e.datos[pedido.id] === undefined && pedido.tipo !== 'adjunto' && pedido.tipo !== 'adjuntos') {
    if (!requerido(pedido) && (L.niega || NO_MAS.test(ctx.texto.trim()))) e.datos[`_omitido_${pedido.id}`] = '';
    else if (!error && ctx.texto.trim() && !(L.campos || []).length) {
      const v = await revisar(pedido, ctx.texto, e, ctx);
      if (v.ok) e.datos[pedido.id] = v.valor; else error = v.motivo;
    }
  }
  if (pedido?.tipo === 'adjuntos' && !ctx.adjuntos.length && (L.termino_adjuntos || L.niega || NO_MAS.test(ctx.texto.trim()))) e.datos.adjuntos = '';
  if (pedido?.tipo === 'adjunto' && !e.adjuntos.length) error = TXT.faltaArchivo;
  const cortado = corte();
  if (cortado) return cortado;

  const sig = faltante(g, e.datos, e.adjuntos);
  if (!sig) {
    e.flujo = 'confirmar'; e.pedido = null; e.intentos = 0;
    return responder(e, `${prefijo}Te resumo lo que voy a cargar:\n${resumen(g, e.datos, e.adjuntos)}\n\n${TXT.confirmar}`, { evento: `gestion:${g.id}:resumen` });
  }
  if (error && pedido && sig.id === pedido.id) {
    e.intentos++;
    const salida = e.intentos >= 3 ? ' Si preferís, escribí "cancelar" o pedí hablar con una persona.' : '';
    return responder(e, `${prefijo}${error}${salida}\n${pregunta(e, sig)}`);
  }
  e.intentos = 0; e.pedido = sig.id;
  return responder(e, `${prefijo}${pregunta(e, sig)}`, { evento: `gestion:${g.id}:${sig.id}` });
}

async function iniciar(e: Estado, g: Gestion, L: Lectura, ctx: Contexto, prefijo = ''): Promise<Salida> {
  limpiarGestion(e);
  e.flujo = 'gestion'; e.gestion = g.id;
  if (e.sucursales.length === 1 && g.campos.some((c) => c.tipo === 'sucursal')) e.datos.sucursal = e.sucursales[0].id;
  const intro = `${prefijo}Perfecto, cargo: *${g.nombre}*.\n${g.aviso ? g.aviso + '\n\n' : ''}`;
  return continuar(e, g, L, ctx, true, intro);
}

function derivar(e: Estado, destino: string, sucursal: string | null): Salida {
  limpiarGestion(e); e.destino = null;
  return { salida: 'DERIVAR', respuesta: TXT.derivando, estado: e, cola: destino, nota: `Pidió hablar con ${destino}${sucursal ? ` · sucursal ${sucursal}` : ''}`, derivacion: { destino, sucursal }, evento: `derivar:${destino}` };
}

function pedirDerivacion(e: Estado, destino: string, ctx: Contexto, L: Lectura): Salida {
  if (e.rol !== 'Franquiciados') { limpiarGestion(e); return responder(e, TXT.colabSinContacto, { evento: 'derivar:no_disponible' }); }
  const d = destino === 'administracion' ? 'administracion' : 'ejecutiva';
  if (d !== 'ejecutiva') return derivar(e, d, e.datos.sucursal || e.sucursales[0]?.id || null);
  const dato = (L.campos || []).find((c) => c.id === 'sucursal')?.valor;
  const suc = e.datos.sucursal || (e.sucursales.length === 1 ? e.sucursales[0].id : null) || (dato ? buscarSucursal(dato, e.sucursales)?.id : null);
  if (suc) return derivar(e, 'ejecutiva', suc);
  limpiarGestion(e);
  e.flujo = 'derivar'; e.destino = 'ejecutiva';
  return responder(e, TXT.pedirSucursalDerivar);
}

export async function turno(e0: Estado, L: Lectura, ctx: Contexto): Promise<Salida> {
  const e = clon(e0);
  const g = e.gestion ? ctx.gestiones.find((x) => x.id === e.gestion) || null : null;
  const tema = L.tema_id ? ctx.temas.find((t) => t.id === L.tema_id) : undefined;
  const num = ctx.texto.trim().match(/^(\d{1,2})\.?$/);
  const elegido = !e.flujo && e.candidatos?.length && num ? e.candidatos[Number(num[1]) - 1] : undefined;
  e.candidatos = [];
  if (elegido?.startsWith('m:') || elegido?.startsWith('a:')) {
    const [menu, area] = elegido.slice(2).split('|');
    if (menu === 'Contactar a un representante') { e.candidatos = ['h:ejecutiva', 'h:administracion']; return responder(e, TXT.elegirContacto); }
    const delMenu = ctx.gestiones.filter((x) => x.menu === menu && (!area || x.area === area));
    const areas = [...new Set(delMenu.map((x) => x.area))];
    const l = !area && areas.length > 1
      ? lista(`${menu}: ¿sobre qué es?`, areas.map((a) => ({ id: `a:${menu}|${a}`, nombre: a })))
      : lista(`${area || menu}: elegí una opción o contámelo con tus palabras.`, delMenu.map((x) => ({ id: `g:${x.id}`, nombre: x.nombre })));
    e.candidatos = l.opciones;
    return responder(e, l.texto, { evento: `menu:${menu}${area ? '|' + area : ''}` });
  }
  if (elegido?.startsWith('h:')) return pedirDerivacion(e, elegido.slice(2), ctx, L);
  const nueva = ctx.gestiones.find((x) => x.id === (elegido?.startsWith('g:') ? elegido.slice(2) : L.gestion_id));

  if (L.intencion === 'cancelar' && e.flujo) { limpiarGestion(e); e.destino = null; return responder(e, TXT.cancelado, { evento: 'cancelar' }); }
  if (L.intencion === 'humano') return pedirDerivacion(e, L.destino_humano || 'ejecutiva', ctx, L);
  if (L.intencion === 'menu' && e.flujo) { limpiarGestion(e); e.destino = null; return mostrarMenu(e, false, 'Dejé la gestión sin cargar.\n'); }

  if (e.flujo === 'derivar') {
    const s = buscarSucursal((L.campos || []).find((c) => c.id === 'sucursal')?.valor || ctx.texto, e.sucursales);
    if (s) return derivar(e, e.destino || 'ejecutiva', s.id);
    if (L.intencion !== 'respuesta') { e.flujo = null; e.destino = null; }
    else return responder(e, `No encuentro esa sucursal entre las tuyas. ${TXT.pedirSucursalDerivar}`);
  }
  if (e.flujo === 'ticket') {
    const n = (L.ticket_numero || ctx.texto).replace(/\D/g, '');
    e.flujo = null;
    if (n) return responder(e, '', { consulta_ticket: n, evento: 'estado_ticket' });
  }

  if (e.flujo === 'confirmar' && g) {
    if ((L.campos || []).length || ctx.adjuntos.length) {
      e.flujo = 'gestion';
      return continuar(e, g, L, ctx, true);
    }
    if (L.afirma && !L.niega) {
      const datos = Object.fromEntries(Object.entries(e.datos).filter(([k]) => !k.startsWith('_') && k !== 'adjuntos'));
      const caso = { gestion: g, sucursal: e.datos.sucursal || null, datos, adjuntos: e.adjuntos, descripcion: descripcionTicket(g, e.datos, e.adjuntos), propiedades: {} };
      limpiarGestion(e);
      return responder(e, '', { caso, evento: `gestion:${g.id}:cargada` });
    }
    if (L.niega) return responder(e, TXT.corregir);
    return responder(e, `${resumen(g, e.datos, e.adjuntos)}\n\n${TXT.confirmar}`);
  }

  if (e.flujo === 'gestion' && g) {
    if (L.intencion === 'consulta' && tema && !(L.campos || []).length) {
      const sig = faltante(g, e.datos, e.adjuntos);
      return responder(e, `${tema.respuesta}${sig ? `\n\nSeguimos con tu gestión: ${pregunta(e, sig)}` : ''}`, { evento: `tema:${tema.id}` });
    }
    if (L.intencion === 'gestion' && nueva && nueva.id !== g.id) return iniciar(e, nueva, L, ctx, 'Dejo la gestión anterior sin cargar. ');
    return continuar(e, g, L, ctx);
  }

  switch (L.intencion) {
    case 'saludo': return mostrarMenu(e);
    case 'menu': return mostrarMenu(e, false);
    case 'gracias': return responder(e, TXT.gracias, { evento: 'gracias' });
    case 'consulta':
      if (tema) { e.ultimo_tema = tema.id; return responder(e, tema.respuesta, { evento: `tema:${tema.id}` }); }
      return mostrarMenu(e, false, TXT.soloTickets + '\n\n');
    case 'estado_ticket': {
      const n = (L.ticket_numero || '').replace(/\D/g, '');
      if (n) return responder(e, '', { consulta_ticket: n, evento: 'estado_ticket' });
      e.flujo = 'ticket';
      return responder(e, TXT.pedirTicket);
    }
    case 'gestion':
    case 'respuesta':
    case 'otra': {
      if (nueva) return iniciar(e, nueva, L, ctx);
      if (L.intencion === 'otra') return responder(e, L.fuera_de_alcance ? TXT.fuera : TXT.noEntendi, { evento: L.fuera_de_alcance ? 'fuera_de_alcance' : 'no_entendi' });
      const cand = (L.gestion_candidatos || []).map((id) => ctx.gestiones.find((x) => x.id === id)).filter((x): x is Gestion => !!x).slice(0, 4);
      if (cand.length) e.candidatos = cand.map((c) => `g:${c.id}`);
      if (cand.length) return responder(e, `¿Cuál de estas es?\n${cand.map((c, i) => `${i + 1}. ${c.nombre}`).join('\n')}`, { evento: 'gestion:candidatos' });
      return responder(e, L.intencion === 'gestion' ? TXT.queGestion : TXT.noEntendi);
    }
    default:
      return responder(e, L.fuera_de_alcance ? TXT.fuera : TXT.noEntendi, { evento: L.fuera_de_alcance ? 'fuera_de_alcance' : 'no_entendi' });
  }
}
