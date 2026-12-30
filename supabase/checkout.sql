-- ROOPAM JEWELLERY: cart, orders, PhonePe QR and manual payment verification
-- Run once in the ROOPAM-JEWELLERY Supabase SQL Editor.
-- Uses the existing public.is_roopam_admin() helper and customer_profiles table.

create table if not exists public.store_settings (
  id boolean primary key default true check (id = true),
  phonepe_qr_url text,
  upi_id text,
  payment_instructions text not null default 'Scan the QR code and pay the exact order amount shown.',
  updated_at timestamptz not null default now()
);
insert into public.store_settings (id) values (true) on conflict (id) do nothing;
alter table public.store_settings enable row level security;
grant select on public.store_settings to anon, authenticated;
grant update on public.store_settings to authenticated;
drop policy if exists "Store payment settings are public to read" on public.store_settings;
create policy "Store payment settings are public to read" on public.store_settings
for select to anon, authenticated using (true);
drop policy if exists "Admins manage store payment settings" on public.store_settings;
create policy "Admins manage store payment settings" on public.store_settings
for update to authenticated using (public.is_roopam_admin()) with check (public.is_roopam_admin());

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references auth.users(id) on delete restrict,
  customer_name text not null,
  customer_mobile text not null,
  delivery_address text not null,
  delivery_city text not null,
  delivery_state text not null,
  delivery_pincode text not null,
  delivery_note text not null default '',
  total_amount numeric(12,2) not null check (total_amount > 0),
  status text not null default 'pending_payment'
    check (status in ('pending_payment','payment_submitted','paid','rejected','processing','shipped','completed','cancelled')),
  payment_proof_path text,
  payment_reference text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists orders_customer_created_idx on public.orders(customer_id, created_at desc);
create index if not exists orders_status_created_idx on public.orders(status, created_at desc);
alter table public.orders enable row level security;
grant select, update on public.orders to authenticated;
drop policy if exists "Customers and admins can view orders" on public.orders;
create policy "Customers and admins can view orders" on public.orders
for select to authenticated using (customer_id = (select auth.uid()) or public.is_roopam_admin());
drop policy if exists "Admins can update orders" on public.orders;
create policy "Admins can update orders" on public.orders
for update to authenticated using (public.is_roopam_admin()) with check (public.is_roopam_admin());

create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  product_code text not null,
  product_name text not null,
  unit_price numeric(12,2) not null check (unit_price >= 0),
  quantity integer not null check (quantity > 0),
  line_total numeric(12,2) not null check (line_total >= 0)
);
create index if not exists order_items_order_idx on public.order_items(order_id);
alter table public.order_items enable row level security;
grant select on public.order_items to authenticated;
drop policy if exists "Customers and admins can view order items" on public.order_items;
create policy "Customers and admins can view order items" on public.order_items
for select to authenticated using (
  exists (select 1 from public.orders o
          where o.id = order_items.order_id
            and (o.customer_id = (select auth.uid()) or public.is_roopam_admin()))
);

-- Prices and totals are calculated in Postgres from the live catalogue, not trusted from the browser.
create or replace function public.create_roopam_order(p_items jsonb, p_address jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_profile record;
  v_item jsonb;
  v_product record;
  v_qty integer;
  v_total numeric(12,2) := 0;
  v_order_id uuid := gen_random_uuid();
  v_name text;
  v_mobile text;
  v_address text;
  v_city text;
  v_state text;
  v_pin text;
  v_note text;
begin
  if v_user is null then raise exception 'Please sign in before placing an order.'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 30 then
    raise exception 'Your cart is empty or contains too many items.';
  end if;
  select full_name, mobile_number into v_profile
  from public.customer_profiles where user_id = v_user;
  if not found then raise exception 'Complete your customer profile before checkout.'; end if;

  v_name := coalesce(nullif(trim(p_address->>'full_name'),''), v_profile.full_name);
  v_mobile := coalesce(nullif(trim(p_address->>'mobile_number'),''), v_profile.mobile_number);
  v_address := nullif(trim(p_address->>'delivery_address'),'');
  v_city := nullif(trim(p_address->>'city'),'');
  v_state := nullif(trim(p_address->>'state'),'');
  v_pin := nullif(trim(p_address->>'pincode'),'');
  v_note := coalesce(p_address->>'delivery_note','');
  if v_address is null or v_city is null or v_state is null or v_pin is null then
    raise exception 'Enter the complete delivery address.';
  end if;
  if length(v_pin) < 5 or length(v_pin) > 10 then raise exception 'Enter a valid delivery PIN code.'; end if;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    v_qty := (v_item->>'quantity')::integer;
    if v_qty < 1 or v_qty > 20 then raise exception 'Each item quantity must be between 1 and 20.'; end if;
    select id, product_code, name, price, stock_qty, is_published
      into v_product
      from public.products
      where id = (v_item->>'product_id')::uuid;
    if not found or not v_product.is_published then raise exception 'A product in your cart is no longer available.'; end if;
    if v_product.stock_qty < v_qty then raise exception 'Insufficient stock for %.', v_product.name; end if;
    v_total := v_total + (v_product.price * v_qty);
  end loop;
  if v_total <= 0 then raise exception 'Order total must be greater than zero.'; end if;

  insert into public.orders (
    id, customer_id, customer_name, customer_mobile, delivery_address,
    delivery_city, delivery_state, delivery_pincode, delivery_note, total_amount
  ) values (
    v_order_id, v_user, v_name, v_mobile, v_address, v_city, v_state, v_pin, v_note, v_total
  );

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    v_qty := (v_item->>'quantity')::integer;
    select id, product_code, name, price into v_product
      from public.products where id = (v_item->>'product_id')::uuid;
    insert into public.order_items(order_id, product_id, product_code, product_name, unit_price, quantity, line_total)
    values (v_order_id, v_product.id, v_product.product_code, v_product.name, v_product.price, v_qty, v_product.price * v_qty);
  end loop;
  return v_order_id;
end;
$$;
revoke all on function public.create_roopam_order(jsonb,jsonb) from public, anon;
grant execute on function public.create_roopam_order(jsonb,jsonb) to authenticated;

-- Payment-proof submission is restricted to the signed-in order owner and the matching private storage path.
create or replace function public.submit_roopam_payment_proof(p_order_id uuid, p_proof_path text, p_reference text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'Please sign in.'; end if;
  update public.orders
     set status = 'payment_submitted',
         payment_proof_path = p_proof_path,
         payment_reference = nullif(trim(p_reference),''),
         updated_at = now()
   where id = p_order_id
     and customer_id = v_user
     and status = 'pending_payment'
     and split_part(p_proof_path,'/',1) = v_user::text
     and split_part(p_proof_path,'/',2) = p_order_id::text;
  if not found then raise exception 'Order not found or payment proof cannot be submitted for this order.'; end if;
end;
$$;
revoke all on function public.submit_roopam_payment_proof(uuid,text,text) from public, anon;
grant execute on function public.submit_roopam_payment_proof(uuid,text,text) to authenticated;

-- Reduce stock only when an administrator confirms payment. The row lock prevents overselling.
create or replace function public.roopam_decrease_stock_on_paid()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare v_item record;
begin
  if new.status = 'paid' and old.status is distinct from 'paid' then
    for v_item in select product_id, quantity, product_name from public.order_items where order_id = new.id
    loop
      if v_item.product_id is not null then
        update public.products
           set stock_qty = stock_qty - v_item.quantity
         where id = v_item.product_id and stock_qty >= v_item.quantity;
        if not found then raise exception 'Insufficient stock while confirming %.', v_item.product_name; end if;
      end if;
    end loop;
  end if;
  return new;
end;
$$;
revoke all on function public.roopam_decrease_stock_on_paid() from public, anon, authenticated;
drop trigger if exists roopam_decrease_stock_on_paid on public.orders;
create trigger roopam_decrease_stock_on_paid
before update of status on public.orders
for each row execute function public.roopam_decrease_stock_on_paid();

-- Public QR image; private customer payment proofs.
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('store-assets','store-assets',true,5242880,array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public=true, file_size_limit=5242880, allowed_mime_types=array['image/jpeg','image/png','image/webp'];
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('payment-proofs','payment-proofs',false,5242880,array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do update set public=false, file_size_limit=5242880, allowed_mime_types=array['image/jpeg','image/png','image/webp','application/pdf'];

drop policy if exists "Public can view store QR assets" on storage.objects;
create policy "Public can view store QR assets" on storage.objects
for select using (bucket_id = 'store-assets');
drop policy if exists "Admins upload store QR assets" on storage.objects;
create policy "Admins upload store QR assets" on storage.objects
for insert to authenticated with check (bucket_id = 'store-assets' and public.is_roopam_admin());

drop policy if exists "Customers upload own payment proof" on storage.objects;
create policy "Customers upload own payment proof" on storage.objects
for insert to authenticated with check (
  bucket_id = 'payment-proofs' and (storage.foldername(name))[1] = (select auth.uid())::text
);
drop policy if exists "Customers and admins read payment proof" on storage.objects;
create policy "Customers and admins read payment proof" on storage.objects
for select to authenticated using (
  bucket_id = 'payment-proofs' and (
    (storage.foldername(name))[1] = (select auth.uid())::text
    or public.is_roopam_admin()
  )
);

