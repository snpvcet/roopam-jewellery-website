-- ROOPAM JEWELLERY: Customer profiles for Google sign-in
-- Run this after the initial schema.sql in the ROOPAM-JEWELLERY project.

create table if not exists public.customer_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  mobile_number text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint customer_mobile_number_length
    check (length(trim(mobile_number)) between 10 and 18)
);

alter table public.customer_profiles enable row level security;

grant select, insert, update on public.customer_profiles to authenticated;

drop policy if exists "Customers can view own profile" on public.customer_profiles;
create policy "Customers can view own profile"
on public.customer_profiles
for select
to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists "Customers can create own profile" on public.customer_profiles;
create policy "Customers can create own profile"
on public.customer_profiles
for insert
to authenticated
with check ((select auth.uid()) = user_id);

drop policy if exists "Customers can update own profile" on public.customer_profiles;
create policy "Customers can update own profile"
on public.customer_profiles
for update
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);
