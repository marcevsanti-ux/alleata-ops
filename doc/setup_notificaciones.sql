-- MODULO NOTIFICACIONES - envio y recepcion automatica de mails (casilla operaciones@alleata.com.ar)
-- Ejecutar en Supabase (SQL Editor). Se puede repetir sin problema.
-- Solo crea objetos nuevos: no toca ninguna tabla existente.
-- El portal (rol admin) administra todo desde la seccion Notificaciones.
-- El backend alleata-agent usa la service role key: lee notif_envios 'pendiente' y los manda,
-- y escribe en notif_entrantes lo que lee por IMAP. Las credenciales de la casilla NO van en la base:
-- viven como variables de entorno en Railway.

-- Plantillas de mail. Variables con {{nombre}} (las completa el backend al armar el envio).
create table if not exists notif_plantillas (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique,
  nombre text not null,
  asunto text not null,
  cuerpo text not null,
  activo boolean not null default true,
  created_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Reglas de envio: cuando (evento / horario) se manda que plantilla a quien.
create table if not exists notif_reglas (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  evento text not null default 'manual',        -- manual | resumen_diario | sla_critico | rollout_vip_resumen | otro
  plantilla_id uuid references notif_plantillas(id) on delete set null,
  destinatarios text[] not null default '{}',
  cc text[] not null default '{}',
  horario text,                                  -- HH:MM hora Buenos Aires, para los programados
  filtros jsonb not null default '{}'::jsonb,
  activo boolean not null default true,
  ultima_ejecucion timestamptz,
  created_by text,
  created_at timestamptz not null default now()
);

-- Cola + historial de envios.
create table if not exists notif_envios (
  id uuid primary key default gen_random_uuid(),
  regla_id uuid references notif_reglas(id) on delete set null,
  plantilla_id uuid references notif_plantillas(id) on delete set null,
  destinatarios text[] not null default '{}',
  cc text[] not null default '{}',
  asunto text not null,
  cuerpo text not null,
  estado text not null default 'pendiente' check (estado in ('pendiente','enviado','error')),
  error text,
  proveedor_id text,
  created_by text,
  created_at timestamptz not null default now(),
  enviado_at timestamptz
);
create index if not exists notif_envios_estado_idx on notif_envios(estado, created_at desc);

-- Mails entrantes leidos de la casilla.
create table if not exists notif_entrantes (
  id uuid primary key default gen_random_uuid(),
  message_id text not null unique,
  remitente text,
  asunto text,
  cuerpo_texto text,
  adjuntos jsonb not null default '[]'::jsonb,
  recibido_en timestamptz,
  estado text not null default 'nuevo' check (estado in ('nuevo','procesado','ignorado','error')),
  regla_id uuid,
  resultado text,
  procesado_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notif_entrantes_estado_idx on notif_entrantes(estado, recibido_en desc);

-- Reglas para los entrantes: si el remitente / asunto coincide, que accion se ejecuta.
create table if not exists notif_reglas_entrantes (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  remitente_contiene text,
  asunto_contiene text,
  accion text not null default 'guardar',        -- guardar | importar_excel | avisar_ally | responder | ignorar
  parametros text,
  prioridad int not null default 100,
  activo boolean not null default true,
  created_by text,
  created_at timestamptz not null default now()
);

-- RLS: solo admin desde el portal (el backend entra con service role y se saltea RLS).
do $$
declare t text;
begin
  foreach t in array array['notif_plantillas','notif_reglas','notif_envios','notif_entrantes','notif_reglas_entrantes']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_admin', t);
    execute format($p$create policy %I on %I for all to authenticated
      using (exists (select 1 from profiles p where p.id = auth.uid() and p.rol = 'admin'))
      with check (exists (select 1 from profiles p where p.id = auth.uid() and p.rol = 'admin'))$p$, t || '_admin', t);
  end loop;
end $$;
