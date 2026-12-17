// Descarga de adjuntos de Botmaker (audio e imagen) para que la IA los lea.
import type { Media } from './ai.ts';

// ─────────────── Adjuntos de Botmaker ───────────────
const SIGNER = 'https://api.botmaker.com/v2.0/private-media/temp-access-link';
const TRUSTED = new Set(['storage.googleapis.com', 'cdn.botmaker.com', 'cdn2.botmaker.com']);
const MAX = 6 * 1024 * 1024;

function sniff(kind: 'image' | 'audio', b: Uint8Array, ct: string): string | null {
  const str = (a: number, z: number) => String.fromCharCode(...b.subarray(a, z));
  if (kind === 'image') {
    if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
    if (b[0] === 0x89 && str(1, 4) === 'PNG') return 'image/png';
    if (str(0, 4) === 'RIFF' && str(8, 12) === 'WEBP') return 'image/webp';
    if (str(4, 8) === 'ftyp' && /hei[cx]|mif1/.test(str(8, 12))) return 'image/heic';
    if (/^image\/(jpeg|png|webp|heic|heif)$/.test(ct)) return ct;
    return null;
  }
  if (str(0, 4) === 'OggS') return 'audio/ogg';
  if (str(0, 4) === 'RIFF' && str(8, 12) === 'WAVE') return 'audio/wav';
  if (str(0, 4) === 'fLaC') return 'audio/flac';
  if (str(0, 3) === 'ID3') return 'audio/mp3';
  if (b[0] === 0xff && (b[1] & 0xf6) === 0xf0) return 'audio/aac';
  if (b[0] === 0xff && (b[1] & 0xe0) === 0xe0) return 'audio/mp3';
  if (str(4, 8) === 'ftyp') return 'audio/mp4';
  if (str(0, 5) === '#!AMR') return 'audio/amr';
  if (/^audio\/(ogg|mpeg|mp3|aac|wav|flac|mp4|m4a|webm|amr)$/.test(ct)) return ct === 'audio/mpeg' ? 'audio/mp3' : ct;
  return null;
}

export async function descargar(att: { type: string; url: string }): Promise<Media | string> {
  const kind = att.type === 'audio' ? 'audio' : att.type === 'image' ? 'image' : null;
  if (!kind) return 'TIPO';
  let url: URL;
  try { url = new URL(att.url); } catch { return 'URL'; }
  if (url.protocol !== 'https:' || !TRUSTED.has(url.hostname)) return 'ORIGEN';
  const signal = AbortSignal.timeout(6000);
  let target = url;
  if (url.hostname === 'storage.googleapis.com' && url.pathname.startsWith('/secured-cdn/')) {
    const token = (Deno.env.get('BRG_BOTMAKER_TOKEN') || '').trim().replace(/^["']|["']$/g, '');
    if (!token) return 'TOKEN_FALTANTE';
    const signer = new URL(SIGNER);
    signer.searchParams.set('file-url', url.href); signer.searchParams.set('expire-minutes', '2');
    const r = await fetch(signer, { signal, headers: { 'access-token': token } });
    if (!r.ok) return 'FIRMA_' + r.status;
    let v = (await r.text()).trim();
    if (v.startsWith('{') || v.startsWith('"')) { try { const p = JSON.parse(v); v = typeof p === 'string' ? p : p?.url ?? p?.link ?? p?.tempAccessLink ?? ''; } catch { return 'FIRMA'; } }
    try { target = new URL(v); } catch { return 'FIRMA'; }
    if (!TRUSTED.has(target.hostname)) return 'FIRMA_ORIGEN';
  }
  let res = await fetch(target, { signal, redirect: 'manual' });
  if (res.status >= 300 && res.status < 400) {
    const loc = res.headers.get('location'); await res.body?.cancel();
    let next: URL;
    try { next = new URL(loc || '', target); } catch { return 'REDIRECCION'; }
    if (next.protocol !== 'https:' || !TRUSTED.has(next.hostname)) return 'REDIRECCION_ORIGEN';
    res = await fetch(next, { signal, redirect: 'error' });
  }
  if (!res.ok) return 'HTTP_' + res.status;
  const ct = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  const buf = new Uint8Array(await res.arrayBuffer());
  if (buf.length > MAX) return 'GRANDE';
  const mimeType = sniff(kind, buf, ct);
  if (!mimeType) {
    const head = Array.from(buf.subarray(0, 8), (x) => x.toString(16).padStart(2, '0')).join('');
    return `FORMATO ${kind} ct=${ct} head=${head} bytes=${buf.length} firmado=${target !== url}`;
  }
  let bin = '';
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return { kind, mimeType, data: btoa(bin) };
}
