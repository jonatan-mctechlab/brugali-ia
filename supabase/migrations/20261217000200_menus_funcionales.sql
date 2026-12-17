-- Menús según la propuesta funcional: sólo carga de tickets y contacto con ejecutiva o Administración.
alter table public.brg_gestiones
  add column if not exists menu text not null default '',
  add column if not exists prioridad text not null default 'MEDIA' check (prioridad in ('URGENTE', 'ALTA', 'MEDIA', 'BAJA')),
  add column if not exists sla text not null default '',
  add column if not exists responsable text not null default '',
  add column if not exists orden int not null default 0;

-- Responsables por área y textos fuera de horario (los datos se cargan aparte: no van en el repo).
create table if not exists public.brg_responsables (
  clave text primary key,                 -- sistemas, logistica, calidad_falla, calidad_estado, marketing, bi, administracion, ejecutiva
  nombre text not null,
  email text,
  hubspot_owner_id text,
  cola text,                              -- clave de cola en Botmaker para derivar (administracion)
  mensaje_fuera_horario text
);
alter table public.brg_responsables enable row level security;
revoke all on public.brg_responsables from anon, authenticated;
grant select, insert, update on public.brg_responsables to service_role;

alter table public.brg_ejecutivas add column if not exists hubspot_owner_id text;

-- El bot nuevo no responde contenido: se apaga la base de conocimiento (queda guardada).
update public.brg_conocimiento set activo = false;
