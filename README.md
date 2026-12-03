# SMAT Chicken — cinematic storefront prototype

A responsive, scroll-led SMAT Chicken concept storefront built to run immediately in a browser without a build step.

## Run the preview

```bash
python3 serve.py
```

Open `http://localhost:4173`. The preview server includes SPA fallback for product, account, cart, checkout, order, and admin-preview paths.

## What works in this prototype

- Eight connected campaign chapters: frozen origin → ice break → marination lab → fire → Alfaham → catalogue → showdown → golden reveal.
- Native scroll progress, CSS 3D-style product tilt, controllable ice fragments, atmospheric canvas particles, chapter progress, and reduced-motion handling.
- Responsive catalogue of six marinated chicken flavour concepts (Tandoori Classic, Smoky BBQ, Peri Peri Heat, Malai Cream, Lemon & Herb, and Pepper Roast), with flavour filters, search, sorting, product details, pack-size variants, and wishlist.
- Persistent local demo cart with non-duplicating line items, quantity updates, remove/clear actions, demo delivery estimates, and a mobile-first checkout form.
- Local demo order creation, unique order numbers, order confirmation/tracking, order history, a guest account view, and a read-only admin preview.
- Keyboard-accessible dialogs, focus management, screen-reader status announcements, deep-linkable product routes, and a no-WebGL path.

## Honest prototype boundaries

This is a **front-end prototype**, not a live store. It uses browser-native HTML, CSS, JavaScript modules, and Canvas rather than Next.js, React Three Fiber, Three.js, or GSAP. The scroll direction is reversible and the experience degrades gracefully, but no server, database, authentication, inventory, fulfilment, payment gateway, or live delivery lookup is connected.

All cart, wishlist, address, and order data stay in local browser storage. The `/admin` route is deliberately read-only and is not a secure admin area. The checkout produces a locally stored demo record only—no payment is taken and no order is sent or dispatched. The flavour names, INR price points, pack sizes, product descriptions, and photography are illustrative concept data. They are not verified business details.

Before launch, replace concept imagery and the typographic placeholder brand lockup with approved SMAT assets; confirm product names, pack sizes, ingredients, allergens, nutrition, storage/cooking instructions, prices, stock and service areas; add real policies and contact information; then build server-side catalogue/cart/order logic, role-based admin authorization, database migrations, secure customer accounts, Razorpay order creation/signature verification, rate limiting, audit logs, and operational monitoring. Never trust client-side prices or totals in a production checkout.
