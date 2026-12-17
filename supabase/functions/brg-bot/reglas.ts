// Reglas deterministas: validan cada dato y arman el ticket. La IA nunca decide estos valores.
import type { Adjunto, Campo, Estado, Gestion, Sucursal } from './tipos.ts';

export const sinAcentos = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

export const requerido = (c: Campo) => c.tipo !== 'adjuntos' && c.requerido !== false;

export type Validado = { ok: true; valor: string } | { ok: false; motivo: string };

// Devuelve el valor normalizado o el motivo (texto aprobado) por el que no sirve.
export function validar(c: Campo, crudo: string, e: Pick<Estado, 'sucursales'>, hoy: Date): Validado {
  const v = String(crudo ?? '').trim();
  if (!v) return { ok: false, motivo: 'No me llegó ese dato.' };
  switch (c.tipo) {
    case 'sucursal': {
      const s = buscarSucursal(v, e.sucursales);
      if (s) return { ok: true, valor: s.id };
      const lista = e.sucursales.map((x) => x.id === x.nombre ? x.id : `${x.id} (${x.nombre})`).join(', ');
      return { ok: false, motivo: lista ? `Esa sucursal no figura entre las tuyas. Tus sucursales son: ${lista}.` : 'No encuentro sucursales asociadas a tu número.' };
    }
    case 'entero': {
      const n = v.replace(/[\s.$]/g, '').replace(/,\d{1,2}$/, '');
      return /^\d{1,15}$/.test(n) ? { ok: true, valor: String(Number(n)) } : { ok: false, motivo: 'Necesito sólo el número, sin letras ni símbolos.' };
    }
    case 'fecha': {
      const f = parseFecha(v, hoy);
      return f ? { ok: true, valor: f } : { ok: false, motivo: 'No entendí la fecha. Escribila así: dd/mm/aaaa.' };
    }
    case 'opcion': {
      const op = (c.opciones || []).find((o) => sinAcentos(o) === sinAcentos(v))
        || (c.opciones || []).find((o) => sinAcentos(v).includes(sinAcentos(o)) || sinAcentos(o).startsWith(sinAcentos(v)));
      return op ? { ok: true, valor: op } : { ok: false, motivo: `Elegí una de estas opciones: ${(c.opciones || []).join(' / ')}.` };
    }
    case 'email':
      return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? { ok: true, valor: v.toLowerCase() } : { ok: false, motivo: 'Ese correo no parece válido.' };
    case 'nombre':
      return v.split(/\s+/).filter((p) => p.length > 1).length >= 2 && v.length <= 120 ? { ok: true, valor: v } : { ok: false, motivo: 'Necesito nombre y apellido.' };
    case 'producto': {
      const cod = v.replace(/\s/g, '').toUpperCase();
      return /^L[A-Z0-9]{7}$/.test(cod) ? { ok: true, valor: cod } : { ok: false, motivo: 'El código tiene 8 caracteres y empieza con la letra L.' };
    }
    case 'texto':
      return v.length <= 1500 ? { ok: true, valor: v } : { ok: false, motivo: 'Es muy largo: resumilo en menos de 1500 caracteres.' };
    default:
      return { ok: false, motivo: 'Para este dato necesito un archivo.' };
  }
}

export function buscarSucursal(v: string, sucursales: Sucursal[]): Sucursal | null {
  const t = sinAcentos(v);
  const num = t.match(/\d+/)?.[0];
  if (num) {
    const porId = sucursales.find((s) => s.id.replace(/\D/g, '') === String(Number(num)) || s.id === num);
    if (porId) return porId;
  }
  return sucursales.find((s) => sinAcentos(s.nombre) === t)
    || (t.length >= 4 ? sucursales.find((s) => sinAcentos(s.nombre).includes(t)) : undefined) || null;
}

export function parseFecha(v: string, hoy: Date): string | null {
  const t = sinAcentos(v);
  const fmt = (d: Date) => `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`;
  const base = new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth(), hoy.getUTCDate()));
  if (t === 'hoy') return fmt(base);
  if (t === 'ayer') return fmt(new Date(base.getTime() - 864e5));
  if (t === 'manana') return fmt(new Date(base.getTime() + 864e5));
  let d: number, m: number, a: number;
  const iso = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  const dmy = t.match(/^(\d{1,2})[/\-.](\d{1,2})(?:[/\-.](\d{2,4}))?$/);
  if (iso) [a, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  else if (dmy) {
    d = Number(dmy[1]); m = Number(dmy[2]);
    a = dmy[3] ? Number(dmy[3]) : base.getUTCFullYear();
    if (a < 100) a += 2000;
  } else return null;
  const f = new Date(Date.UTC(a, m - 1, d));
  if (f.getUTCMonth() !== m - 1 || f.getUTCDate() !== d || a < 2020 || a > base.getUTCFullYear() + 1) return null;
  return fmt(f);
}

// Hora argentina para fechas relativas ("hoy", "ayer").
export const hoyAR = (now = new Date()) => new Date(now.getTime() - 3 * 3600e3);

export function faltante(g: Gestion, datos: Record<string, string>, adjuntos: Adjunto[]): Campo | null {
  for (const c of g.campos) {
    if (c.tipo === 'adjunto') { if (!adjuntos.length && !datos[c.id]) return c; continue; }
    if (c.tipo === 'adjuntos') { if (datos[c.id] === undefined && adjuntos.length < 3) return c; continue; }
    if (datos[c.id] === undefined && requerido(c)) return c;
    if (datos[c.id] === undefined && !requerido(c) && datos[`_omitido_${c.id}`] === undefined) return c;
  }
  return null;
}

export function resumen(g: Gestion, datos: Record<string, string>, adjuntos: Adjunto[]) {
  const lineas = [`• Gestión: ${g.nombre}`];
  for (const c of g.campos) {
    if (c.tipo === 'adjunto' || c.tipo === 'adjuntos') continue;
    const v = datos[c.id];
    if (v) lineas.push(`• ${c.etiqueta}: ${c.tipo === 'producto' && datos.producto_desc ? `${v} (${datos.producto_desc})` : v}`);
  }
  if (adjuntos.length) lineas.push(`• Adjuntos: ${adjuntos.length}`);
  return lineas.join('\n');
}

export function descripcionTicket(g: Gestion, datos: Record<string, string>, adjuntos: Adjunto[], responsable?: string | null) {
  const lineas: string[] = [];
  for (const c of g.campos) {
    if (c.tipo === 'adjunto' || c.tipo === 'adjuntos') continue;
    const v = datos[c.id];
    if (v) lineas.push(`${c.etiqueta}: ${c.tipo === 'producto' && datos.producto_desc ? `${v} - ${datos.producto_desc}` : v}`);
  }
  adjuntos.forEach((a, i) => lineas.push(`Adjunto ${i + 1}: ${a.url}`));
  lineas.push('', `Prioridad: ${g.prioridad} · Resolución esperada: ${g.sla}`);
  if (responsable) lineas.push(`Responsable: ${responsable}`);
  lineas.push('Cargado por el asistente IA de WhatsApp.');
  return lineas.join('\n');
}

// Prioridad del Excel funcional → valores internos de HubSpot (verificar que el portal tenga URGENT).
export const PRIORIDAD_HUBSPOT: Record<string, string> = { URGENTE: 'URGENT', ALTA: 'HIGH', MEDIA: 'MEDIUM', BAJA: 'LOW' };

export function propiedadesTicket(g: Gestion, datos: Record<string, string>, descripcion: string, telefono: string, ownerId?: string | null) {
  const p: Record<string, string> = {
    subject: g.asunto, content: descripcion, hs_pipeline: g.pipeline, hs_pipeline_stage: g.etapa, telefono,
  };
  if (g.prioridad && PRIORIDAD_HUBSPOT[g.prioridad]) p.hs_ticket_priority = PRIORIDAD_HUBSPOT[g.prioridad];
  if (ownerId) p.hubspot_owner_id = ownerId;
  if (datos.sucursal) p.id_sucursal = datos.sucursal;
  for (const c of g.campos) {
    if (!c.propiedad || !datos[c.id]) continue;
    p[c.propiedad] = c.tipo === 'producto' ? (datos.producto_desc || datos[c.id]) : datos[c.id];
  }
  return p;
}
