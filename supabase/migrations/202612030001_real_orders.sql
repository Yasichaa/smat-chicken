create extension if not exists pgcrypto with schema extensions;

create table public.admin_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.store_settings (
  id integer primary key check (id = 1),
  orders_enabled boolean not null default false,
  delivery_fee_minor integer check (delivery_fee_minor >= 0),
  free_delivery_threshold_minor integer check (free_delivery_threshold_minor > 0),
  allowed_pin_codes text[] not null default '{}',
  updated_at timestamptz not null default now()
);

insert into public.store_settings (id) values (1) on conflict (id) do nothing;

create table public.products (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (length(trim(name)) between 2 and 120),
  category text not null check (length(trim(category)) between 1 and 80),
  description text not null default '' check (length(description) <= 2000),
  ingredients text not null default '' check (length(ingredients) <= 4000),
  allergen_info text not null default '' check (length(allergen_info) <= 1000),
  nutrition_info text not null default '' check (length(nutrition_info) <= 2000),
  storage_instructions text not null default '' check (length(storage_instructions) <= 1000),
  cooking_instructions text not null default '' check (length(cooking_instructions) <= 2000),
  image_url text check (image_url is null or image_url ~ '^https://'),
  is_active boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (not is_active or (
    length(trim(ingredients)) > 0 and length(trim(allergen_info)) > 0 and
    length(trim(storage_instructions)) > 0 and length(trim(cooking_instructions)) > 0
  ))
);

create table public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  sku text not null unique check (length(trim(sku)) between 1 and 80),
  label text not null check (length(trim(label)) between 1 and 80),
  pack_grams integer not null check (pack_grams > 0),
  price_minor integer not null check (price_minor > 0),
  stock_qty integer not null default 0 check (stock_qty >= 0),
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.orders (
  id uuid primary key,
  idempotency_key uuid not null unique,
  order_code text not null unique,
  tracking_token_hash bytea not null unique,
  customer_name text not null,
  phone_e164 text not null,
  address jsonb not null,
  whatsapp_opt_in_at timestamptz not null,
  status text not null default 'received'
    check (status in ('received', 'confirmed', 'preparing', 'out_for_delivery', 'delivered', 'cancelled')),
  subtotal_minor bigint not null check (subtotal_minor >= 0),
  delivery_minor integer not null check (delivery_minor >= 0),
  total_minor bigint not null check (total_minor >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (total_minor = subtotal_minor + delivery_minor)
);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  product_id uuid references public.products (id) on delete set null,
  variant_id uuid references public.product_variants (id) on delete set null,
  product_name text not null,
  variant_label text not null,
  sku text not null,
  quantity integer not null check (quantity between 1 and 99),
  unit_price_minor integer not null check (unit_price_minor > 0),
  line_total_minor bigint not null check (line_total_minor = unit_price_minor * quantity)
);

create table public.order_status_history (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  status text not null
    check (status in ('received', 'confirmed', 'preparing', 'out_for_delivery', 'delivered', 'cancelled')),
  created_at timestamptz not null default now()
);

create table public.notification_outbox (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  event_type text not null check (event_type in ('order_created', 'order_status')),
  order_status text not null
    check (order_status in ('received', 'confirmed', 'preparing', 'out_for_delivery', 'delivered', 'cancelled')),
  status text not null default 'pending'
    check (status in ('pending', 'processing', 'failed', 'sent', 'skipped')),
  attempt_count integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  claimed_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

create index notification_outbox_due_idx
  on public.notification_outbox (next_attempt_at, created_at)
  where status in ('pending', 'failed', 'processing');
create index orders_recent_idx on public.orders (created_at desc);
create index products_active_sort_idx on public.products (sort_order, name) where is_active;
create index variants_active_idx on public.product_variants (product_id, pack_grams) where is_active;

create function public.is_store_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.admin_users where user_id = (select auth.uid())
  );
$$;

revoke all on function public.is_store_admin() from public, anon;
grant execute on function public.is_store_admin() to authenticated;

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger products_set_updated_at before update on public.products
for each row execute function public.set_updated_at();
create trigger variants_set_updated_at before update on public.product_variants
for each row execute function public.set_updated_at();
create trigger settings_set_updated_at before update on public.store_settings
for each row execute function public.set_updated_at();
create trigger orders_set_updated_at before update on public.orders
for each row execute function public.set_updated_at();

create function public.guard_order_status_transition()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.status is distinct from old.status and not (
    (old.status = 'received' and new.status in ('confirmed', 'cancelled')) or
    (old.status = 'confirmed' and new.status in ('preparing', 'cancelled')) or
    (old.status = 'preparing' and new.status in ('out_for_delivery', 'cancelled')) or
    (old.status = 'out_for_delivery' and new.status = 'delivered')
  ) then
    raise exception 'invalid_order_status_transition';
  end if;
  return new;
end;
$$;

create trigger orders_guard_status before update of status on public.orders
for each row execute function public.guard_order_status_transition();

create function public.record_order_event()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.order_status_history (order_id, status) values (new.id, new.status);
    insert into public.notification_outbox (order_id, event_type, order_status)
    values (new.id, 'order_created', new.status);
  elsif new.status is distinct from old.status then
    insert into public.order_status_history (order_id, status) values (new.id, new.status);
    insert into public.notification_outbox (order_id, event_type, order_status)
    values (new.id, 'order_status', new.status);
    if new.status = 'cancelled' then
      update public.product_variants pv
      set stock_qty = pv.stock_qty + item.quantity
      from public.order_items item
      where item.order_id = new.id and item.variant_id = pv.id;
    end if;
  end if;
  return new;
end;
$$;

create trigger orders_record_event after insert or update of status on public.orders
for each row execute function public.record_order_event();

create view public.public_product_catalog
with (security_barrier = true)
as
select
  p.id, p.slug, p.name, p.category, p.description, p.ingredients, p.allergen_info,
  p.nutrition_info, p.storage_instructions, p.cooking_instructions,
  p.image_url, p.sort_order,
  jsonb_agg(
    jsonb_build_object(
      'id', v.id, 'sku', v.sku, 'label', v.label,
      'pack_grams', v.pack_grams, 'price_minor', v.price_minor
    ) order by v.pack_grams
  ) as variants
from public.products p
join public.product_variants v on v.product_id = p.id and v.is_active and v.stock_qty > 0
where p.is_active
group by p.id;

create function public.create_order(
  p_order_id uuid,
  p_idempotency_key uuid,
  p_tracking_token text,
  p_customer_name text,
  p_phone_e164 text,
  p_address jsonb,
  p_items jsonb,
  p_whatsapp_opt_in boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_settings public.store_settings%rowtype;
  v_line record;
  v_variant public.product_variants%rowtype;
  v_existing public.orders%rowtype;
  v_order_code text;
  v_subtotal bigint := 0;
  v_delivery integer;
  v_total bigint;
  v_items jsonb := '[]'::jsonb;
begin
  if p_order_id is null or p_idempotency_key is null or p_order_id <> p_idempotency_key or
     p_tracking_token !~ '^[A-Za-z0-9_-]{43}$' then
    raise exception 'invalid_order_request';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text, 0));
  select * into v_existing from public.orders where idempotency_key = p_idempotency_key;
  if found then
    if v_existing.id <> p_order_id then
      raise exception 'idempotency_key_conflict';
    end if;
    return jsonb_build_object(
      'order_id', v_existing.id, 'order_code', v_existing.order_code,
      'status', v_existing.status,
      'subtotal_minor', v_existing.subtotal_minor, 'delivery_minor', v_existing.delivery_minor,
      'total_minor', v_existing.total_minor
    );
  end if;
  if p_whatsapp_opt_in is not true then
    raise exception 'whatsapp_opt_in_required';
  end if;
  if length(trim(p_customer_name)) not between 2 and 120 or
     p_phone_e164 !~ '^\+[1-9][0-9]{7,14}$' or
     jsonb_typeof(p_address) is distinct from 'object' or
     case when jsonb_typeof(p_items) = 'array'
       then jsonb_array_length(p_items) not between 1 and 20 else true end then
    raise exception 'invalid_order_request';
  end if;

  select * into v_settings from public.store_settings where id = 1 for share;
  if not found or not v_settings.orders_enabled or
     v_settings.delivery_fee_minor is null or
     cardinality(v_settings.allowed_pin_codes) = 0 then
    raise exception 'orders_not_configured';
  end if;
  if not (p_address->>'pin' = any(v_settings.allowed_pin_codes)) then
    raise exception 'delivery_unavailable';
  end if;

  for v_line in
    select (input.item->>'variant_id')::uuid as variant_id,
           sum((input.item->>'quantity')::integer)::integer as quantity
    from jsonb_array_elements(p_items) as input(item)
    group by (input.item->>'variant_id')::uuid
    order by (input.item->>'variant_id')::uuid
  loop
    if v_line.quantity not between 1 and 99 then
      raise exception 'invalid_order_quantity';
    end if;
    select pv.* into v_variant
    from public.product_variants pv
    join public.products p on p.id = pv.product_id
    where pv.id = v_line.variant_id and pv.is_active and p.is_active
    for update of pv, p;
    if not found or v_variant.stock_qty < v_line.quantity then
      raise exception 'item_unavailable';
    end if;

    v_subtotal := v_subtotal + (v_variant.price_minor::bigint * v_line.quantity);
    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'product_id', v_variant.product_id,
      'variant_id', v_variant.id,
      'product_name', (select name from public.products where id = v_variant.product_id),
      'variant_label', v_variant.label,
      'sku', v_variant.sku,
      'quantity', v_line.quantity,
      'unit_price_minor', v_variant.price_minor,
      'line_total_minor', v_variant.price_minor::bigint * v_line.quantity
    ));
    update public.product_variants
    set stock_qty = stock_qty - v_line.quantity
    where id = v_variant.id;
  end loop;

  v_delivery := case
    when v_settings.free_delivery_threshold_minor is not null
      and v_subtotal >= v_settings.free_delivery_threshold_minor then 0
    else v_settings.delivery_fee_minor
  end;
  v_total := v_subtotal + v_delivery;
  loop
    v_order_code := 'ZAF-' || to_char(now() at time zone 'UTC', 'YYMMDD') || '-' ||
      upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 16));
    exit when not exists (select 1 from public.orders where order_code = v_order_code);
  end loop;

  insert into public.orders (
    id, idempotency_key, order_code, tracking_token_hash, customer_name, phone_e164, address,
    whatsapp_opt_in_at, status, subtotal_minor, delivery_minor, total_minor
  ) values (
    p_order_id, p_idempotency_key, v_order_code,
    digest(convert_to(p_tracking_token, 'UTF8'), 'sha256'),
    trim(p_customer_name), p_phone_e164, p_address, now(), 'received',
    v_subtotal, v_delivery, v_total
  );

  insert into public.order_items (
    order_id, product_id, variant_id, product_name, variant_label, sku,
    quantity, unit_price_minor, line_total_minor
  )
  select p_order_id, item.product_id, item.variant_id, item.product_name,
         item.variant_label, item.sku, item.quantity, item.unit_price_minor,
         item.line_total_minor
  from jsonb_to_recordset(v_items) as item(
    product_id uuid, variant_id uuid, product_name text, variant_label text,
    sku text, quantity integer, unit_price_minor integer, line_total_minor bigint
  );

  return jsonb_build_object(
    'order_id', p_order_id, 'order_code', v_order_code,
    'status', 'received',
    'subtotal_minor', v_subtotal, 'delivery_minor', v_delivery,
    'total_minor', v_total, 'items', v_items
  );
end;
$$;

create function public.get_order_tracking(p_order_code text, p_tracking_token text)
returns jsonb
language sql
security definer
set search_path = public, extensions, pg_temp
as $$
  select jsonb_build_object(
    'order_code', o.order_code,
    'status', o.status,
    'created_at', o.created_at,
    'updated_at', o.updated_at,
    'history', coalesce((
      select jsonb_agg(jsonb_build_object('status', h.status, 'created_at', h.created_at) order by h.created_at)
      from public.order_status_history h where h.order_id = o.id
    ), '[]'::jsonb)
  )
  from public.orders o
  where o.order_code = p_order_code
    and o.tracking_token_hash = digest(convert_to(p_tracking_token, 'UTF8'), 'sha256')
  limit 1;
$$;

create function public.save_product(p_product jsonb, p_variants jsonb)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_product_id uuid;
  v_variant record;
  v_variant_ids uuid[] := '{}';
begin
  if not public.is_store_admin() then
    raise exception 'admin_required';
  end if;
  if jsonb_typeof(p_product) is distinct from 'object' or
     jsonb_typeof(p_variants) is distinct from 'array' or
     jsonb_array_length(p_variants) not between 1 and 20 then
    raise exception 'invalid_product';
  end if;

  v_product_id := coalesce(nullif(p_product->>'id', '')::uuid, gen_random_uuid());
  insert into public.products (
    id, slug, name, category, description, ingredients, allergen_info,
    nutrition_info, storage_instructions, cooking_instructions,
    image_url, is_active, sort_order
  ) values (
    v_product_id, trim(p_product->>'slug'), trim(p_product->>'name'),
    trim(p_product->>'category'), coalesce(p_product->>'description', ''),
    coalesce(p_product->>'ingredients', ''), coalesce(p_product->>'allergen_info', ''),
    coalesce(p_product->>'nutrition_info', ''), coalesce(p_product->>'storage_instructions', ''),
    coalesce(p_product->>'cooking_instructions', ''),
    nullif(trim(p_product->>'image_url'), ''),
    coalesce((p_product->>'is_active')::boolean, false),
    coalesce((p_product->>'sort_order')::integer, 0)
  )
  on conflict (id) do update set
    slug = excluded.slug,
    name = excluded.name,
    category = excluded.category,
    description = excluded.description,
    ingredients = excluded.ingredients,
    allergen_info = excluded.allergen_info,
    nutrition_info = excluded.nutrition_info,
    storage_instructions = excluded.storage_instructions,
    cooking_instructions = excluded.cooking_instructions,
    image_url = excluded.image_url,
    is_active = excluded.is_active,
    sort_order = excluded.sort_order;

  for v_variant in
    select * from jsonb_to_recordset(p_variants) as row_data(
      id uuid, sku text, label text, pack_grams integer,
      price_minor integer, stock_qty integer, is_active boolean
    )
  loop
    if v_variant.id is not null and not exists (
      select 1 from public.product_variants
      where id = v_variant.id and product_id = v_product_id
    ) then
      raise exception 'variant_not_found';
    end if;
    v_variant.id := coalesce(v_variant.id, gen_random_uuid());
    v_variant_ids := array_append(v_variant_ids, v_variant.id);
    insert into public.product_variants (
      id, product_id, sku, label, pack_grams, price_minor, stock_qty, is_active
    ) values (
      v_variant.id, v_product_id, trim(v_variant.sku), trim(v_variant.label),
      v_variant.pack_grams, v_variant.price_minor, v_variant.stock_qty,
      coalesce(v_variant.is_active, false)
    )
    on conflict (id) do update set
      sku = excluded.sku,
      label = excluded.label,
      pack_grams = excluded.pack_grams,
      price_minor = excluded.price_minor,
      stock_qty = excluded.stock_qty,
      is_active = excluded.is_active;
  end loop;

  update public.product_variants
  set is_active = false
  where product_id = v_product_id and not (id = any(v_variant_ids));
  return v_product_id;
end;
$$;

create function public.claim_notification_outbox(p_limit integer default 20)
returns table (id uuid, order_id uuid, event_type text, order_status text, attempt_count integer)
language sql
security definer
set search_path = public, pg_temp
as $$
  with due as (
    select n.id
    from public.notification_outbox n
    where (n.status in ('pending', 'failed') and n.next_attempt_at <= now())
       or (n.status = 'processing' and n.claimed_at < now() - interval '5 minutes')
    order by n.created_at
    for update skip locked
    limit greatest(1, least(p_limit, 100))
  )
  update public.notification_outbox n
  set status = 'processing', claimed_at = now(), attempt_count = n.attempt_count + 1
  from due
  where n.id = due.id
  returning n.id, n.order_id, n.event_type, n.order_status, n.attempt_count;
$$;

alter table public.admin_users enable row level security;
alter table public.store_settings enable row level security;
alter table public.products enable row level security;
alter table public.product_variants enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_status_history enable row level security;
alter table public.notification_outbox enable row level security;

create policy "Admins can read their own role" on public.admin_users
for select to authenticated using (user_id = (select auth.uid()));
create policy "Admins manage store settings" on public.store_settings
for all to authenticated using ((select public.is_store_admin()))
with check ((select public.is_store_admin()));
create policy "Admins manage products" on public.products
for all to authenticated using ((select public.is_store_admin()))
with check ((select public.is_store_admin()));
create policy "Admins manage product variants" on public.product_variants
for all to authenticated using ((select public.is_store_admin()))
with check ((select public.is_store_admin()));
create policy "Admins read orders" on public.orders
for select to authenticated using ((select public.is_store_admin()));
create policy "Admins update order status" on public.orders
for update to authenticated using ((select public.is_store_admin()))
with check ((select public.is_store_admin()));
create policy "Admins read order items" on public.order_items
for select to authenticated using ((select public.is_store_admin()));
create policy "Admins read status history" on public.order_status_history
for select to authenticated using ((select public.is_store_admin()));
create policy "Admins read notification queue" on public.notification_outbox
for select to authenticated using ((select public.is_store_admin()));

revoke all on public.admin_users, public.store_settings, public.products,
  public.product_variants, public.orders, public.order_items,
  public.order_status_history, public.notification_outbox from anon, authenticated;
grant select on public.admin_users to authenticated;
grant select, update on public.store_settings to authenticated;
grant select, insert, update on public.products, public.product_variants to authenticated;
grant select (id, order_code, customer_name, phone_e164, address, whatsapp_opt_in_at,
  status, subtotal_minor, delivery_minor, total_minor, created_at, updated_at)
  on public.orders to authenticated;
grant select on public.order_items, public.order_status_history to authenticated;
grant select (id, order_id, event_type, order_status, status, attempt_count, last_error, created_at)
  on public.notification_outbox to authenticated;
grant update (status) on public.orders to authenticated;
grant select on public.public_product_catalog to anon, authenticated;

revoke all on function public.create_order(uuid, uuid, text, text, text, jsonb, jsonb, boolean)
  from public, anon, authenticated;
grant execute on function public.create_order(uuid, uuid, text, text, text, jsonb, jsonb, boolean)
  to service_role;
revoke all on function public.get_order_tracking(text, text) from public, anon, authenticated;
grant execute on function public.get_order_tracking(text, text) to service_role;
revoke all on function public.save_product(jsonb, jsonb) from public, anon;
grant execute on function public.save_product(jsonb, jsonb) to authenticated;
revoke all on function public.claim_notification_outbox(integer) from public, anon, authenticated;
grant execute on function public.claim_notification_outbox(integer) to service_role;

grant all on public.admin_users, public.store_settings, public.products,
  public.product_variants, public.orders, public.order_items,
  public.order_status_history, public.notification_outbox to service_role;
grant usage, select on all sequences in schema public to service_role;

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'orders') then
    alter publication supabase_realtime add table public.orders;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'products') then
    alter publication supabase_realtime add table public.products;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'product_variants') then
    alter publication supabase_realtime add table public.product_variants;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notification_outbox') then
    alter publication supabase_realtime add table public.notification_outbox;
  end if;
end;
$$;
