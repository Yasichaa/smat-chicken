# SMAT Chicken store

Responsive storefront for the verified marinated-chicken catalogue, with persistent orders, customer status tracking, a protected **Zaff Orders** dashboard, and transactional WhatsApp updates. The frontend remains browser-native HTML, CSS, and JavaScript modules; there is no build step.

## Current state

The Supabase URL and public anon key in `supabase-config.js` are intentionally blank. The database, Meta Business account, approved WhatsApp templates, real products, stock, and delivery rules have not been provisioned. The storefront therefore shows **no example products and accepts no orders** until those real values and services are configured. No online payment is collected.

## Run the static preview

```powershell
python serve.py
```

Open `http://localhost:4173`. The server is a static preview only; it is not the order API. Real Supabase Edge Function calls require a matching `PUBLIC_SITE_URL` and browser configuration.

## Backend architecture

- `supabase/migrations/202612030001_real_orders.sql` creates the product/variant catalogue, staff allowlist, delivery settings, orders and item snapshots, status history, notification outbox, security policies, and server-side RPCs.
- `public.public_product_catalog` exposes only products explicitly published with active, positive-stock variants. All illustrative catalog records were removed.
- `create-order` validates customer data and consent, then calls a transactional database function that locks stock, rechecks active prices and delivery PIN rules, decrements inventory, computes the final INR total, creates an idempotent order, and queues WhatsApp confirmation.
- Customer order IDs use `ZAF-YYMMDD-XXXXXXXXXXXXXXXX`. A separate HMAC-derived private token is returned once and included in the private tracking link. The database stores only its hash; the tracking endpoint returns order status and timestamps, never customer contact or address data.
- Authenticated staff use Supabase Auth plus the `admin_users` allowlist. RLS restricts catalog, settings, orders, and the notification queue. Status changes follow a server-enforced progression; cancellation returns reserved stock.
- A database outbox queues order-created and status-change events. `dispatch-whatsapp` sends only approved Meta WhatsApp message templates and retries transient failures. The dashboard subscribes to Supabase Realtime for new orders and catalog changes.

## Supabase setup

1. Create a Supabase project and link it with the Supabase CLI. Apply the migration and deploy the functions:

   ```powershell
   supabase login
   supabase link --project-ref YOUR_PROJECT_REF
   supabase db push
   supabase functions deploy store-status --no-verify-jwt
   supabase functions deploy create-order --no-verify-jwt
   supabase functions deploy track-order --no-verify-jwt
   supabase functions deploy dispatch-whatsapp --no-verify-jwt
   ```

2. Set `SUPABASE_URL` and the public anon/publishable key in `supabase-config.js`. These two values are browser-visible; **never place a service-role key or WhatsApp credential in this file**. The official Supabase JS client is lazy-loaded from esm.sh only when the public configuration is present.

3. Configure Edge Function secrets in Supabase's secrets/settings UI. The service-role key must remain server-side. Required settings:

   - `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`
   - `PUBLIC_SITE_URL` (the exact public origin; HTTPS outside local development)
   - `ORDERS_ENABLED=false`, `NOTIFICATIONS_ENABLED=false` initially
   - `TRACKING_TOKEN_SECRET` and `NOTIFICATION_DISPATCH_SECRET` (each at least 32 random characters; keep the tracking secret stable or previously issued links stop working)
   - `META_ACCESS_TOKEN`, `META_PHONE_NUMBER_ID`, `META_GRAPH_API_VERSION`
   - `META_TEMPLATE_ORDER_CREATED`, `META_TEMPLATE_ORDER_STATUS`, `META_TEMPLATE_LANGUAGE`

   The phone-number ID is the **Meta WhatsApp Business Platform sender ID**. It is not the customer-initiated `wa.me` recipient number from the earlier prototype. Keep every provider credential in Supabase secrets, never in the browser or repository.

4. Disable public account sign-ups. Create/invite staff accounts in Supabase Auth. Add only approved staff IDs to `public.admin_users` from the SQL editor:

   ```sql
   insert into public.admin_users (user_id)
   select id from auth.users where email = 'ADMIN_EMAIL'
   on conflict (user_id) do nothing;
   ```

5. Sign in at `/admin` (Zaff Orders). Add actual product descriptions, ingredients, allergens, nutrition, pack labels/weights, prices, SKU, stock, storage/cooking instructions, and optional HTTPS image URLs. A product cannot be published without ingredients, allergen, storage, and cooking information; only active, stocked variants are public. Configure the delivery fee, optional free-delivery threshold, and actual allowed PIN codes in the dashboard. Do not enable ordering until the real catalog and delivery rules are confirmed.

6. In Meta, set up and verify the WhatsApp Business sender, obtain the production access token, and create/approve two **transactional** templates. `META_TEMPLATE_ORDER_CREATED` must accept two body parameters (order ID, private tracking link); `META_TEMPLATE_ORDER_STATUS` must accept three (order ID, status, tracking link). Match the approved language code. Checkout requires explicit transactional WhatsApp opt-in; it is not marketing consent.

7. Enable Supabase Vault, `pg_cron`, and `pg_net`. Add two Vault secrets named `smat_functions_url` (the project URL, for example `https://PROJECT_REF.supabase.co`) and `smat_dispatch_secret` (the same value as `NOTIFICATION_DISPATCH_SECRET`). Then run this in the SQL editor to poll the retry queue once per minute:

   ```sql
   select cron.schedule(
     'smat-whatsapp-outbox',
     '* * * * *',
     $job$
       select net.http_post(
         url := (select decrypted_secret from vault.decrypted_secrets where name = 'smat_functions_url')
                || '/functions/v1/dispatch-whatsapp',
         headers := jsonb_build_object(
           'Content-Type', 'application/json',
           'x-dispatch-secret',
           (select decrypted_secret from vault.decrypted_secrets where name = 'smat_dispatch_secret')
         ),
         body := '{"limit":20}'::jsonb
       );
     $job$
   );
   ```

   Keep the schedule active so failed messages retry. The worker is at-least-once: a rare provider-accepted/database-write failure can lead to a duplicate WhatsApp message.

8. Test staff login, public catalog visibility, stock and PIN failures, order creation/idempotent retry, private tracking, status progression, and Meta template delivery in a staging project. Only after the function secrets, notification schedule, and real store settings are verified, set `NOTIFICATIONS_ENABLED=true` and `ORDERS_ENABLED=true` in Supabase secrets and enable orders in Zaff Orders.

## Order status and privacy

Staff can move orders through `received → confirmed → preparing → out_for_delivery → delivered`; eligible non-terminal states may be cancelled. The database records the timestamped status history and queues a WhatsApp update. The customer tracking link is a bearer secret—share it only with the customer. Order records contain names, phone numbers, and delivery addresses; set a retention/deletion policy and publish the business's privacy, delivery, food-safety, and refund policies before launch.

No Supabase project or Meta credentials are connected to this repository, so migrations and outbound WhatsApp cannot be exercised against production from this workspace. The repository does not include verified product data, delivery coverage, or stock. Configure edge/API rate limits and abuse protection with the production host before opening checkout publicly.
