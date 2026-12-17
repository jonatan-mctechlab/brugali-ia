// Genera supabase/migrations/20261217000100_gestiones.sql desde semilla.ts.
// Uso: deno run -A scripts/generar-semilla.ts
import { GESTIONES } from '../supabase/functions/brg-bot/semilla.ts';

const q = (v: string | undefined | null) => v == null ? 'null' : `'${v.replace(/'/g, "''")}'`;
const filas = GESTIONES.map((g) =>
  `  (${q(g.id)}, ${q(g.area)}, ${q(g.nombre)}, ${q(g.cuando)}, ${q(`{${g.roles.join(',')}}`)}, ${q(g.asunto)}, ${q(g.pipeline)}, ${q(g.etapa)}, ${q(g.aviso)}, ${q(JSON.stringify(g.campos))}::jsonb)`);
const sql = `-- Catálogo inicial de gestiones (generado por scripts/generar-semilla.ts; no editar a mano).
insert into public.brg_gestiones (id, area, nombre, cuando, roles, asunto, pipeline, etapa, aviso, campos) values
${filas.join(',\n')}
on conflict (id) do update set area = excluded.area, nombre = excluded.nombre, cuando = excluded.cuando, roles = excluded.roles,
  asunto = excluded.asunto, pipeline = excluded.pipeline, etapa = excluded.etapa, aviso = excluded.aviso, campos = excluded.campos, actualizado = now();
`;
await Deno.writeTextFile(new URL('../supabase/migrations/20261217000100_gestiones.sql', import.meta.url), sql);
console.log(`${GESTIONES.length} gestiones`);
