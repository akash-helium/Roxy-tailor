-- One WhatsApp message per order and kind (created / ready). Written only by the send-whatsapp function.
create table if not exists public.whatsapp_log (
  order_code text not null,
  kind text not null check (kind in ('created', 'ready')),
  sent_at timestamptz not null default now(),
  primary key (order_code, kind)
);

alter table public.whatsapp_log enable row level security;
