-- ROOPAM JEWELLERY database setup.
-- Run this in the SQL Editor of the intended ROOPAM Supabase project only.
create extension if not exists pgcrypto;

create table if not exists public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.admin_users enable row level security;
drop policy if exists "Admins can read admin list" on public.admin_users;
create policy "Admins can read admin list" on public.admin_users
for select to authenticated using (exists (select 1 from public.admin_users a where a.user_id = auth.uid()));

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  product_code text not null unique,
  name text not null,
  category text not null,
  price numeric(12,2) not null default 0 check (price >= 0),
  weight_g numeric(10,3) not null default 0 check (weight_g >= 0),
  stock_qty integer not null default 0 check (stock_qty >= 0),
  description text not null default '',
  image_urls text[] not null default '{}',
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.products enable row level security;
drop policy if exists "Anyone can view published products" on public.products;
create policy "Anyone can view published products" on public.products
for select to anon, authenticated using (is_published = true or exists (select 1 from public.admin_users a where a.user_id = auth.uid()));
drop policy if exists "Admins can insert products" on public.products;
create policy "Admins can insert products" on public.products
for insert to authenticated with check (exists (select 1 from public.admin_users a where a.user_id = auth.uid()));
drop policy if exists "Admins can update products" on public.products;
create policy "Admins can update products" on public.products
for update to authenticated using (exists (select 1 from public.admin_users a where a.user_id = auth.uid())) with check (exists (select 1 from public.admin_users a where a.user_id = auth.uid()));
drop policy if exists "Admins can delete products" on public.products;
create policy "Admins can delete products" on public.products
for delete to authenticated using (exists (select 1 from public.admin_users a where a.user_id = auth.uid()));

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('product-images','product-images',true,5242880,array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public=true,file_size_limit=5242880,allowed_mime_types=array['image/jpeg','image/png','image/webp'];
drop policy if exists "Public can view product images" on storage.objects;
create policy "Public can view product images" on storage.objects for select using (bucket_id='product-images');
drop policy if exists "Admins can upload product images" on storage.objects;
create policy "Admins can upload product images" on storage.objects for insert to authenticated with check (bucket_id='product-images' and exists (select 1 from public.admin_users a where a.user_id=auth.uid()));
drop policy if exists "Admins can update product images" on storage.objects;
create policy "Admins can update product images" on storage.objects for update to authenticated using (bucket_id='product-images' and exists (select 1 from public.admin_users a where a.user_id=auth.uid())) with check (bucket_id='product-images' and exists (select 1 from public.admin_users a where a.user_id=auth.uid()));
drop policy if exists "Admins can delete product images" on storage.objects;
create policy "Admins can delete product images" on storage.objects for delete to authenticated using (bucket_id='product-images' and exists (select 1 from public.admin_users a where a.user_id=auth.uid()));

-- After creating your administrator user through Supabase Authentication,
-- add that user's UUID here (replace the placeholder):
-- insert into public.admin_users(user_id) values ('00000000-0000-0000-0000-000000000000');