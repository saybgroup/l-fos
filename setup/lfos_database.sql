-- L-FOS online storage. In Supabase open SQL Editor, paste all of this and press Run.
-- It adds one new table and leaves every BuildTrace table alone. It is safe to run twice.
create table if not exists public.lfos_records (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  path       text not null check (path ~ '^[a-z]+/[A-Za-z0-9_-]{1,100}$'),
  data       jsonb check (data is null or octet_length(data::text) < 300000),
  updated_at timestamptz not null default now(),
  primary key (user_id, path)
);
create index if not exists lfos_records_changed on public.lfos_records (user_id, updated_at);

create or replace function public.lfos_touch() returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end $$;
drop trigger if exists lfos_touch on public.lfos_records;
create trigger lfos_touch before insert or update on public.lfos_records for each row execute function public.lfos_touch();

-- Each person can read and change only their own records.
alter table public.lfos_records enable row level security;
revoke all on public.lfos_records from anon, authenticated;
grant select, insert, update on public.lfos_records to authenticated;
drop policy if exists lfos_read on public.lfos_records;
drop policy if exists lfos_add on public.lfos_records;
drop policy if exists lfos_change on public.lfos_records;
create policy lfos_read on public.lfos_records for select to authenticated using (user_id = (select auth.uid()));
create policy lfos_add on public.lfos_records for insert to authenticated with check (user_id = (select auth.uid()));
create policy lfos_change on public.lfos_records for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
notify pgrst, 'reload schema';
