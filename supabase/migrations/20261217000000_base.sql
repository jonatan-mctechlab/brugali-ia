-- Asistente IA de Brugali · tablas base.
-- Todas con RLS activo y sin acceso para anon/authenticated: sólo las usa la función con la clave de servicio.

create table if not exists public.brg_gestiones (
  id text primary key,
  area text not null,
  nombre text not null,
  cuando text not null,
  roles text[] not null default '{Franquiciados,Colaborador}',
  asunto text not null,
  pipeline text not null,
  etapa text not null,
  aviso text,
  campos jsonb not null default '[]',
  activa boolean not null default true,
  actualizado timestamptz not null default now()
);

create table if not exists public.brg_conocimiento (
  id text primary key,
  area text not null,
  tema text not null,
  palabras_clave text not null default '',
  respuesta text not null,
  roles text[] not null default '{}',          -- vacío = todos
  activo boolean not null default true,
  actualizado timestamptz not null default now()
);

create table if not exists public.brg_sesiones (
  contact_ref text primary key,
  estado jsonb not null,
  ultimo_id text,
  ultima_respuesta jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.brg_casos (
  id bigint generated always as identity primary key,
  contact_ref text not null,
  telefono text not null,
  gestion text not null,
  sucursal text,
  asunto text not null,
  pipeline text not null,
  etapa text not null,
  descripcion text not null,
  datos jsonb not null default '{}',
  adjuntos jsonb not null default '[]',
  propiedades jsonb not null default '{}',
  estado text not null check (estado in ('pendiente', 'simulado', 'enviado', 'error_envio')),
  numero text,
  hubspot_id text,
  error text,
  idempotencia text not null unique,
  creado timestamptz not null default now()
);
create index if not exists brg_casos_telefono on public.brg_casos (telefono, numero);

create table if not exists public.brg_eventos (
  id bigint generated always as identity primary key,
  contact_ref text not null,
  rol text,
  evento text not null,
  intencion text,
  creado timestamptz not null default now()
);

-- Sucursal -> ejecutiva de cuenta y clave de cola en Botmaker.
create table if not exists public.brg_ejecutivas (
  sucursal text primary key,
  ejecutiva text not null,
  cola text not null
);

-- Contactos de prueba: permiten probar con un número que no está en la base de Brugali.
create table if not exists public.brg_contactos_prueba (
  telefono text primary key,                    -- últimos 10 dígitos
  rol text not null check (rol in ('Franquiciados', 'Colaborador')),
  sucursales jsonb not null default '[]',       -- [{"id":"12","nombre":"12"}]
  activo boolean not null default true
);

do $$
declare t text;
begin
  foreach t in array array['brg_gestiones','brg_conocimiento','brg_sesiones','brg_casos','brg_eventos','brg_ejecutivas','brg_contactos_prueba'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update on public.%I to service_role', t);
  end loop;
end $$;
grant usage, select on all sequences in schema public to service_role;
