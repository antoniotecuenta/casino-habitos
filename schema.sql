-- Casino de Hábitos: una fila por usuario con todo su casino. Va en el mismo proyecto que Bestiario y Orfeo.
-- Pégalo en Supabase → SQL Editor → New query → Run.
create table if not exists public.casino (
  user_id     uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  data        jsonb not null,
  actualizado bigint not null default 0,
  updated_at  timestamptz not null default now()
);

alter table public.casino enable row level security;

drop policy if exists "casino_leer"   on public.casino;
drop policy if exists "casino_crear"  on public.casino;
drop policy if exists "casino_editar" on public.casino;

create policy "casino_leer"   on public.casino for select to authenticated using (auth.uid() = user_id);
create policy "casino_crear"  on public.casino for insert to authenticated with check (auth.uid() = user_id);
create policy "casino_editar" on public.casino for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
