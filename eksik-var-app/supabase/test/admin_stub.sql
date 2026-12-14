-- Yerel test saplaması: canlı projede yönetici şeması (admins + is_admin) zaten var.
-- ÜRETİMDE ÇALIŞTIRMAYIN. Yalnız is_admin() yoksa kurar.
do $$ begin
  if to_regprocedure('public.is_admin()') is null then
    create table if not exists public.admins (user_id uuid primary key references auth.users(id) on delete cascade);
    alter table public.admins enable row level security;
    create function public.is_admin() returns boolean language sql stable security definer set search_path = public as
      'select auth.uid() is not null and exists (select 1 from public.admins where user_id = auth.uid())';
    grant execute on function public.is_admin() to authenticated;
  end if;
end $$;
