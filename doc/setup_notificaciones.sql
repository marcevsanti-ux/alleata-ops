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
  evento text not null default 'manual',        -- manual | rollout_vip_semanal | resumen_diario | sla_critico | otro
  plantilla_id uuid references notif_plantillas(id) on delete set null,
  destinatarios text[] not null default '{}',
  cc text[] not null default '{}',
  dias text,                                     -- lun-vie | lun..dom | null = todos los dias (programados)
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

-- Plantilla de ejemplo: resumen semanal de Rollout VIP (HTML con estilos en linea, compatible con Gmail/Outlook).
-- El backend reemplaza las {{variables}}; el Excel va adjunto. Editable desde el portal (Notificaciones > Plantillas).
insert into notif_plantillas (codigo, nombre, asunto, cuerpo) values (
  'rollout_vip_semanal',
  'Rollout VIP - resumen semanal',
  'Rollout VIP — resumen semanal {{fecha}}',
  $tpl$<div style="background:#f3f5f7;padding:24px 0;font-family:Arial,Helvetica,sans-serif;color:#1f2933">
<table role="presentation" width="600" align="center" style="margin:0 auto;background:#ffffff;border-radius:8px;overflow:hidden;border-collapse:collapse">
<tr><td style="background:#0f172a;padding:22px 28px">
  <div style="color:#1dbf8e;font-size:12px;letter-spacing:1px;font-weight:bold">ALLEATA · OPERACIONES</div>
  <div style="color:#ffffff;font-size:22px;font-weight:bold;margin-top:4px">⭐ Rollout VIP</div>
  <div style="color:#94a3b8;font-size:12px;margin-top:4px">Resumen semanal · corte {{corte}}</div>
</td></tr>
<tr><td style="padding:24px 28px">
  <p style="margin:0 0 16px;font-size:14px">Hola, te dejamos cómo viene el seguimiento del ranking de Ventas. El detalle completo va en el Excel adjunto.</p>
  <table role="presentation" width="100%" style="border-collapse:collapse;font-size:13px">
    <tr style="background:#f1f5f9;color:#475569;font-weight:bold"><td style="padding:8px 10px">Indicador</td><td align="right" style="padding:8px 10px">AMBA</td><td align="right" style="padding:8px 10px">Interior</td><td align="right" style="padding:8px 10px">Total</td></tr>
    <tr><td style="padding:8px 10px;border-bottom:1px solid #e2e8f0">Cuentas en el ranking</td><td align="right" style="padding:8px 10px;border-bottom:1px solid #e2e8f0">{{cuentas_amba}}</td><td align="right" style="padding:8px 10px;border-bottom:1px solid #e2e8f0">{{cuentas_interior}}</td><td align="right" style="padding:8px 10px;border-bottom:1px solid #e2e8f0"><b>{{cuentas_total}}</b></td></tr>
    <tr><td style="padding:8px 10px;border-bottom:1px solid #e2e8f0">Cuentas con OT</td><td align="right" style="padding:8px 10px;border-bottom:1px solid #e2e8f0">{{cuentas_ot_amba}}</td><td align="right" style="padding:8px 10px;border-bottom:1px solid #e2e8f0">{{cuentas_ot_interior}}</td><td align="right" style="padding:8px 10px;border-bottom:1px solid #e2e8f0"><b>{{cuentas_ot_total}}</b></td></tr>
    <tr><td style="padding:8px 10px;border-bottom:1px solid #e2e8f0">OT en proceso</td><td align="right" style="padding:8px 10px;border-bottom:1px solid #e2e8f0">{{proceso_amba}}</td><td align="right" style="padding:8px 10px;border-bottom:1px solid #e2e8f0">{{proceso_interior}}</td><td align="right" style="padding:8px 10px;border-bottom:1px solid #e2e8f0"><b>{{proceso_total}}</b></td></tr>
    <tr><td style="padding:8px 10px;border-bottom:1px solid #e2e8f0">OT exitosas</td><td align="right" style="padding:8px 10px;border-bottom:1px solid #e2e8f0">{{exitosas_amba}}</td><td align="right" style="padding:8px 10px;border-bottom:1px solid #e2e8f0">{{exitosas_interior}}</td><td align="right" style="padding:8px 10px;border-bottom:1px solid #e2e8f0"><b>{{exitosas_total}}</b></td></tr>
  </table>
  <p style="margin:18px 0 0;font-size:13px;color:#475569">Avance: <b style="color:#0f766e">{{avance_total}}</b> de las cuentas del ranking ya tiene OT.</p>
</td></tr>
<tr><td style="background:#f8fafc;padding:14px 28px;font-size:11px;color:#94a3b8">Mensaje automático de operaciones@alleata.com.ar · Alleata Ops</td></tr>
</table></div>$tpl$
) on conflict (codigo) do nothing;

-- Regla de ejemplo (INACTIVA y sin destinatarios): viernes 18:00 hs. Cargar destinatarios y activar desde el portal.
insert into notif_reglas (nombre, evento, plantilla_id, dias, horario, activo)
select 'Rollout VIP - viernes 18:00', 'rollout_vip_semanal', p.id, 'vie', '18:00', false
from notif_plantillas p
where p.codigo = 'rollout_vip_semanal'
  and not exists (select 1 from notif_reglas where evento = 'rollout_vip_semanal');
