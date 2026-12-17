// Genera supabase/migrations/20261217000100_gestiones.sql desde semilla.ts.
// Uso: deno run -A scripts/generar-semilla.ts
import { GESTIONES } from '../supabase/functions/brg-bot/semilla.ts';

const q = (v: string | undefined | null) => v == null ? 'null' : `'${v.replace(/'/g, "''")}'`;
const filas = GESTIONES.map((g, i) =>
  `  (${q(g.id)}, ${q(g.menu)}, ${q(g.area)}, ${q(g.nombre)}, ${q(g.cuando)}, ${q(`{${g.roles.join(',')}}`)}, ${q(g.asunto)}, ${q(g.pipeline)}, ${q(g.etapa)}, ${q(g.prioridad)}, ${q(g.sla)}, ${q(g.responsable)}, ${q(g.aviso)}, ${q(JSON.stringify(g.campos))}::jsonb, ${i + 1}, true)`);
const sql = `-- Catálogo de gestiones según la propuesta funcional (generado por scripts/generar-semilla.ts; no editar a mano).
-- Desactiva las gestiones anteriores y carga las vigentes.
update public.brg_gestiones set activa = false;
insert into public.brg_gestiones (id, menu, area, nombre, cuando, roles, asunto, pipeline, etapa, prioridad, sla, responsable, aviso, campos, orden, activa) values
${filas.join(',\n')}
on conflict (id) do update set menu = excluded.menu, area = excluded.area, nombre = excluded.nombre, cuando = excluded.cuando, roles = excluded.roles,
  asunto = excluded.asunto, pipeline = excluded.pipeline, etapa = excluded.etapa, prioridad = excluded.prioridad, sla = excluded.sla,
  responsable = excluded.responsable, aviso = excluded.aviso, campos = excluded.campos, orden = excluded.orden, activa = true, actualizado = now();
`;
await Deno.writeTextFile(new URL('../supabase/migrations/20261217000300_gestiones_funcionales.sql', import.meta.url), sql);
console.log(`${GESTIONES.length} gestiones`);
