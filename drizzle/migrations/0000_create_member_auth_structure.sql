create type public.app_role as enum ('consumer', 'agent', 'admin');
create type public.account_status as enum ('active', 'suspended');
create type public.agent_application_status as enum ('pending', 'approved', 'rejected');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 50),
  email text not null,
  status public.account_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select on public.profiles to authenticated;
grant all on public.profiles to service_role;
alter table public.profiles enable row level security;
create policy "Members can read their own profile"
on public.profiles for select to authenticated
using ((select auth.uid()) = id);

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  role public.app_role not null,
  unique (user_id, role)
);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;
create policy "Members can read their own roles"
on public.user_roles for select to authenticated
using ((select auth.uid()) = user_id);

create table public.agent_applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade unique,
  status public.agent_application_status not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select, insert on public.agent_applications to authenticated;
grant all on public.agent_applications to service_role;
alter table public.agent_applications enable row level security;
create policy "Members can read their own agent application"
on public.agent_applications for select to authenticated
using ((select auth.uid()) = user_id);
create policy "Members can submit only a pending application for themselves"
on public.agent_applications for insert to authenticated
with check ((select auth.uid()) = user_id and status = 'pending');

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.user_roles
    where user_id = _user_id
      and role = _role
  )
$$;
revoke execute on function public.has_role(uuid, public.app_role) from public, anon;
grant execute on function public.has_role(uuid, public.app_role) to authenticated, service_role;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name, email)
  values (
    new.id,
    left(coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''), split_part(new.email, '@', 1), '會員'), 50),
    new.email
  );
  insert into public.user_roles (user_id, role)
  values (new.id, 'consumer');
  return new;
end;
$$;
revoke all on function public.handle_new_user() from public, anon, authenticated;
grant execute on function public.handle_new_user() to service_role;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();