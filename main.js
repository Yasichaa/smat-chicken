import { products, categories, replaceProducts, productById, productBySlug, variantFor, formatINR } from './catalog.js';
import {
  subscribeCart, getCartLines, getCartCount, getTotals, addToCart, setCartQuantity,
  removeCartLine, clearCart, hydrateCart, toggleWishlist, getWishlist
} from './store.js';
import { initCinematic } from './cinematic.js';
import { getSupabaseClient, isSupabaseConfigured } from './supabase-client.js';

const overlay = document.getElementById('overlay');
const dialog = document.getElementById('dialog');
const grid = document.getElementById('product-grid');
const searchInput = document.getElementById('product-search');
const sortSelect = document.getElementById('product-sort');
const resultCount = document.getElementById('result-count');
const showAllButton = document.getElementById('show-all');
const toast = document.getElementById('toast');
const mobileMenu = document.getElementById('mobile-menu');
const menuTrigger = document.querySelector('.menu-trigger');
let activeFilter = 'All';
let expandedCatalogue = true;
let previousFocus = null;
let toastTimer = 0;
let detailQuantity = 1;
let detailVariant = null;
let lastRoute = '/';
let catalogLoaded = false;
let catalogLoadError = false;
let orderingAvailable = false;
let adminChannel = null;
let ordersPage = 0;
let checkoutRequestId = null;
const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)');
const ORDER_STAGES = ['received', 'confirmed', 'preparing', 'out_for_delivery', 'delivered'];

const escapeHtml = (input = '') => String(input).replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[character]));

function announce(message) {
  const live = document.getElementById('live-region');
  if (live) live.textContent = message;
}

function showToast(message, withCartLink = false) {
  if (!toast) return;
  toast.innerHTML = `<span>${escapeHtml(message)}</span>${withCartLink ? '<button type="button" data-open-cart>View bag</button>' : ''}`;
  toast.classList.add('show');
  announce(message);
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove('show'), 3600);
}

function setCartBadge() {
  const count = getCartCount();
  document.querySelectorAll('.cart-count').forEach((element) => { element.textContent = String(count); });
  document.querySelectorAll('.cart-trigger').forEach((element) => {
    element.setAttribute('aria-label', `Open cart, ${count} ${count === 1 ? 'item' : 'items'}`);
  });
}

function currentPrice(product) {
  return Math.min(...product.variants.map((variant) => variant.price));
}

function productCard(product) {
  const variant = product.variants[0];
  const saved = getWishlist().includes(product.id);
  const label = `${product.category} flavour`;
  const image = product.image
    ? `<img src="${escapeHtml(product.image)}" alt="${escapeHtml(product.name)}" loading="lazy">`
    : '<span class="product-photo-missing">PHOTO COMING SOON</span>';
  return `
    <article class="product-card" data-category="${escapeHtml(product.category)}">
      <a class="product-visual" href="/products/${escapeHtml(product.slug)}" data-product-route="${escapeHtml(product.slug)}" aria-label="View ${escapeHtml(product.name)} details">
        ${image}
        <span class="visual-shade" aria-hidden="true"></span>
        <span class="visual-label">${escapeHtml(label)}</span>
      </a>
      <button class="product-save ${saved ? 'is-saved' : ''}" type="button" data-wishlist="${escapeHtml(product.id)}" aria-label="${saved ? 'Remove' : 'Save'} ${escapeHtml(product.name)} ${saved ? 'from' : 'to'} wishlist" aria-pressed="${saved}">${saved ? '♥' : '♡'}</button>
      <div class="product-info">
        <div class="product-topline"><span>${escapeHtml(product.category)} flavour</span><span>MARINATED CHICKEN</span></div>
        <h3><a href="/products/${escapeHtml(product.slug)}" data-product-route="${escapeHtml(product.slug)}">${escapeHtml(product.name)}</a></h3>
        <p class="product-desc">${escapeHtml(product.description)}</p>
        <div class="product-bottom">
          <div class="product-price">${formatINR(currentPrice(product))}<small>from</small></div>
          <div class="card-actions">
            <button class="card-view" type="button" data-open-product="${escapeHtml(product.id)}">Details</button>
            <button class="quick-add" type="button" data-quick-add="${escapeHtml(product.id)}" data-variant="${escapeHtml(variant.id)}">QUICK ADD&nbsp; +</button>
          </div>
        </div>
      </div>
    </article>`;
}

function filteredProducts() {
  const query = (searchInput?.value || '').trim().toLowerCase();
  let list = products.filter((product) => {
    const filterMatch = activeFilter === 'All' || product.category === activeFilter;
    const queryMatch = !query || `${product.name} ${product.category} ${product.description}`.toLowerCase().includes(query);
    return filterMatch && queryMatch;
  });

  if (activeFilter === 'All' && !query && !expandedCatalogue) {
    list = list.slice(0, 4);
  }

  const sort = sortSelect?.value || 'featured';
  if (sort === 'price-low') list.sort((a, b) => currentPrice(a) - currentPrice(b));
  if (sort === 'price-high') list.sort((a, b) => currentPrice(b) - currentPrice(a));
  if (sort === 'name') list.sort((a, b) => a.name.localeCompare(b.name));
  return list;
}

function renderCatalogue() {
  if (!grid) return;
  const flavourCount = document.getElementById('flavour-count');
  if (flavourCount) flavourCount.textContent = String(products.length);
  const filters = document.getElementById('collection-filters');
  if (filters) {
    const filterNames = ['All', ...categories()];
    if (!filterNames.includes(activeFilter)) activeFilter = 'All';
    filters.innerHTML = `${filterNames.map((name) => `<button class="collection-chip ${activeFilter === name ? 'is-active' : ''}" type="button" data-filter="${escapeHtml(name)}" aria-pressed="${activeFilter === name}">${name === 'All' ? 'All flavours' : escapeHtml(name)}${name === 'All' ? ` <span>${String(products.length).padStart(2, '0')}</span>` : ''}</button>`).join('')}`;
  }
  if (!catalogLoaded) {
    resultCount.textContent = 'Catalogue loading';
    grid.innerHTML = '<div class="catalogue-empty"><strong>Loading the live catalogue…</strong></div>';
    if (showAllButton) showAllButton.hidden = true;
    return;
  }
  const list = filteredProducts();
  const queryActive = Boolean((searchInput?.value || '').trim());
  if (activeFilter === 'All' && !queryActive && !expandedCatalogue) {
    resultCount.textContent = `${list.length} of ${products.length} flavours`;
  } else {
    resultCount.textContent = `${list.length} ${list.length === 1 ? 'product' : 'products'}`;
  }
  const emptyTitle = catalogLoadError
    ? 'The live catalogue could not be loaded.'
    : !isSupabaseConfigured()
      ? 'The live store catalogue is not connected.'
      : products.length === 0
        ? 'The store has not published its verified catalogue yet.'
        : 'No flavours found.';
  const emptyCopy = catalogLoadError
    ? 'Please try again later. Orders stay disabled until live store data is available.'
    : !isSupabaseConfigured() || products.length === 0
      ? 'No example products or prices are shown. The store can add verified products in Zaff Orders.'
      : 'Try another search or flavour.';
  grid.innerHTML = list.length
    ? list.map(productCard).join('')
    : `<div class="catalogue-empty"><strong>${escapeHtml(emptyTitle)}</strong><p>${escapeHtml(emptyCopy)}</p>${catalogLoadError ? '<button class="text-link dark-link" type="button" data-reload-catalog>Try again</button>' : ''}</div>`;
  if (showAllButton) {
    const shouldShow = products.length > 4 && activeFilter === 'All' && !queryActive;
    showAllButton.hidden = !shouldShow;
    showAllButton.innerHTML = expandedCatalogue ? 'Show fewer flavours <span aria-hidden="true">↑</span>' : 'View the full range <span aria-hidden="true">↓</span>';
  }
}

function updateFilter(value) {
  activeFilter = value;
  document.querySelectorAll('.collection-chip').forEach((chip) => {
    const active = chip.dataset.filter === value;
    chip.classList.toggle('is-active', active);
    chip.setAttribute('aria-pressed', String(active));
  });
  renderCatalogue();
}

function openOverlay(kind, html, focusSelector = '.close-button') {
  previousFocus = document.activeElement;
  overlay.dataset.kind = kind;
  dialog.innerHTML = html;
  overlay.hidden = false;
  document.body.classList.add('modal-open');
  window.requestAnimationFrame(() => {
    const focusTarget = dialog.querySelector(focusSelector) || dialog.querySelector('button, input, select, textarea, a[href]') || dialog;
    focusTarget?.focus({ preventScroll: true });
  });
}

function closeOverlayOnly() {
  if (!overlay || overlay.hidden) return;
  overlay.hidden = true;
  delete overlay.dataset.kind;
  dialog.innerHTML = '';
  document.body.classList.remove('modal-open');
  if (previousFocus && document.contains(previousFocus)) previousFocus.focus({ preventScroll: true });
  previousFocus = null;
}

function dismissOverlay() {
  const path = cleanPath(location.pathname);
  if (path !== '/') {
    history.replaceState({}, '', '/');
    document.title = 'SMAT Chicken — Find Your Flavour';
  }
  closeOverlayOnly();
}

function cleanPath(path) {
  const clean = decodeURIComponent(path).replace(/\/+$/, '');
  return clean || '/';
}

function navigate(path, replace = false) {
  if (cleanPath(location.pathname) !== cleanPath(path)) {
    if (replace) history.replaceState({}, '', path);
    else history.pushState({}, '', path);
  }
  renderRoute();
}

function dialogHeader(eyebrow, title, closeLabel = 'Close dialog') {
  return `<header class="dialog-head"><div><div class="dialog-eyebrow">${escapeHtml(eyebrow)}</div><h2 id="dialog-title">${escapeHtml(title)}</h2></div><button class="close-button" type="button" data-close-view aria-label="${escapeHtml(closeLabel)}">×</button></header>`;
}

function openProduct(product, pushRoute = true) {
  if (!product) return;
  detailVariant = product.variants[0].id;
  detailQuantity = 1;
  if (pushRoute) {
    navigate(`/products/${product.slug}`);
    return;
  }
  renderProductDetail(product);
}

function renderProductDetail(product) {
  const variant = variantFor(product, detailVariant);
  const label = `${product.category} flavour`;
  const image = product.image
    ? `<img id="detail-main-img" src="${escapeHtml(product.image)}" alt="${escapeHtml(product.name)}">`
    : '<div class="detail-photo-missing">Product photo not supplied</div>';
  const variantOptions = product.variants.map((item) => `<option value="${escapeHtml(item.id)}" ${item.id === variant.id ? 'selected' : ''}>${escapeHtml(item.label)}</option>`).join('');
  const productDetails = [
    ['Ingredients', product.ingredients],
    ['Allergen information', product.allergenInfo],
    ['Nutrition', product.nutritionInfo],
    ['Storage', product.storageInstructions],
    ['Cooking instructions', product.cookingInstructions]
  ].filter(([, value]) => value).map(([label, value]) => `<div><b>${label}</b><p>${escapeHtml(value)}</p></div>`).join('');
  const related = products.filter((item) => item.id !== product.id && item.category === product.category).slice(0, 2);
  openOverlay('product', `
    ${dialogHeader(escapeHtml(label), product.name)}
    <div class="product-detail-layout">
      <div class="detail-gallery">
        <div class="detail-main-image">${image}</div>
      </div>
      <div class="detail-info">
        <div class="detail-category">${escapeHtml(label)}</div>
        <h2>${escapeHtml(product.name)}</h2>
        <p class="detail-description">${escapeHtml(product.description)}</p>
        <div class="detail-price" id="detail-price">${formatINR(variant.price)} <small>per pack</small></div>
        <div class="detail-fields">
          <label class="field-label">Pack size / variant
            <select id="detail-variant">${variantOptions}</select>
          </label>
        </div>
        <div class="detail-quantity-row"><span>Quantity</span><div class="quantity-control" aria-label="Choose quantity"><button type="button" data-detail-qty="minus" aria-label="Decrease quantity">−</button><span id="detail-quantity">1</span><button type="button" data-detail-qty="plus" aria-label="Increase quantity">+</button></div></div>
        <button class="button button-primary full-button" type="button" data-detail-add="${escapeHtml(product.id)}">Add to bag <span aria-hidden="true">↗</span></button>
        <p class="detail-delivery"><b>Delivery information</b> · delivery availability and final charges are confirmed at checkout.</p>
        <div class="product-facts">${productDetails}</div>
        ${related.length ? `<div class="related-products"><div class="tiny-label">MORE IN ${escapeHtml(product.category.toUpperCase())}</div><div class="related-links">${related.map((item) => `<a href="/products/${escapeHtml(item.slug)}" data-product-route="${escapeHtml(item.slug)}">${escapeHtml(item.name)} <span>↗</span></a>`).join('')}</div></div>` : ''}
      </div>
    </div>
  `, '.close-button');
  dialog.dataset.productId = product.id;
}

function renderCart(pushRoute = false) {
  if (pushRoute) { navigate('/cart'); return; }
  const lines = getCartLines();
  if (!lines.length) {
    openOverlay('cart', `
      ${dialogHeader('YOUR BAG', 'A little room for good things.')}
      <div class="dialog-content"><div class="empty-state"><div class="empty-icon" aria-hidden="true">✳</div><h3>Your bag is taking a breather.</h3><p>Choose an available flavour from the verified store catalogue.</p><a class="button button-primary" href="#shop" data-close-shop>Explore the flavours <span aria-hidden="true">↗</span></a></div></div>
    `);
    return;
  }
  const totals = getTotals();
  const lineHtml = lines.map((line) => `
    <article class="cart-line" data-product-id="${escapeHtml(line.product.id)}" data-variant-id="${escapeHtml(line.variant.id)}">
      <div class="cart-thumb">${line.product.image ? `<img src="${escapeHtml(line.product.image)}" alt="${escapeHtml(line.product.name)}">` : '<span aria-hidden="true">SMAT</span>'}</div>
      <div class="cart-line-main"><h3>${escapeHtml(line.product.name)}</h3><p>${escapeHtml(line.variant.label)} · ${formatINR(line.variant.price)} each</p>
        <div class="cart-line-tools"><div class="quantity-control" aria-label="Quantity for ${escapeHtml(line.product.name)}"><button type="button" data-cart-qty="minus" data-focus-key="qty-${escapeHtml(line.product.id)}-${escapeHtml(line.variant.id)}-minus" aria-label="Decrease ${escapeHtml(line.product.name)} quantity">−</button><span>${line.quantity}</span><button type="button" data-cart-qty="plus" data-focus-key="qty-${escapeHtml(line.product.id)}-${escapeHtml(line.variant.id)}-plus" aria-label="Increase ${escapeHtml(line.product.name)} quantity">+</button></div><button type="button" class="remove-item" data-remove-line>Remove</button></div>
      </div><strong class="cart-line-price">${formatINR(line.lineTotal)}</strong>
    </article>`).join('');
  openOverlay('cart', `
    ${dialogHeader(`YOUR BAG · ${getCartCount()} ${getCartCount() === 1 ? 'ITEM' : 'ITEMS'}`, 'The good stuff, together.')}
    <div class="dialog-content"><div class="cart-lines">${lineHtml}</div>
      <button type="button" class="remove-item" data-clear-cart style="margin-top:1rem">Clear bag</button>
      <div class="cart-summary">
        <div class="summary-row"><span>Catalog subtotal</span><strong>${formatINR(totals.subtotal)}</strong></div>
        <p class="summary-note">The server checks current stock and calculates delivery and the final total when you place the order. No online payment is collected.</p>
        <button type="button" class="button button-primary full-button" data-go-checkout>Continue to checkout <span aria-hidden="true">↗</span></button>
      </div>
    </div>
  `);
}

function checkoutSummaryMarkup(lines = getCartLines()) {
  const totals = getTotals();
  const items = lines.map((line) => `<div class="checkout-item"><span>${escapeHtml(line.product.name)} · ${escapeHtml(line.variant.label)} × ${line.quantity}</span><strong>${formatINR(line.lineTotal)}</strong></div>`).join('');
  return `<h3>Your order</h3>${items}<div class="summary-row" style="margin-top:1rem"><span>Catalog subtotal</span><strong>${formatINR(totals.subtotal)}</strong></div>
    <div class="checkout-estimate"><b>FINAL TOTAL AT ORDER CONFIRMATION</b>The server rechecks current availability and calculates delivery and total from the store's configured rules. No online payment is collected.</div>`;
}

function openCheckout(pushRoute = false) {
  if (pushRoute) { navigate('/checkout'); return; }
  const lines = getCartLines();
  if (!lines.length) {
    showToast('Your bag is empty. Add a product before checkout.');
    renderCart(true);
    return;
  }
  if (!orderingAvailable) {
    openOverlay('checkout', `
      ${dialogHeader('SECURE CHECKOUT', 'Online ordering is not available yet')}
      <div class="dialog-content"><div class="empty-state"><h3>The store is still being set up.</h3><p>We are not accepting orders until the live catalogue, delivery rules, and WhatsApp notifications are configured. Your details have not been submitted.</p><a class="button button-primary" href="#shop" data-close-shop>Return to the catalogue</a></div></div>
    `);
    return;
  }
  openOverlay('checkout', `
    ${dialogHeader('SECURE CHECKOUT', 'Place your order')}
    <div class="checkout-layout">
      <div class="checkout-form-wrap">
        <h3 class="checkout-title">Where should we deliver?</h3>
        <p class="form-disclaimer checkout-intro">Your details and order are sent securely to the store to check stock, service area, and final charges. The store will confirm the order and send status updates on WhatsApp.</p>
        <form class="checkout-form" id="checkout-form" novalidate>
          <div class="checkout-grid">
            <label class="field-label">Full name <input name="name" autocomplete="name" required minlength="2" placeholder="Your name"></label>
            <label class="field-label">WhatsApp number <input name="mobile" type="tel" autocomplete="tel" required pattern="\\+[1-9][0-9]{7,14}" maxlength="16" placeholder="+919876543210" aria-describedby="mobile-hint"><span id="mobile-hint" class="form-disclaimer">Include your country code without spaces, for example +919876543210.</span></label>
            <label class="field-label wide">House / building <input name="house" autocomplete="address-line1" required placeholder="House or building"></label>
            <label class="field-label wide">Street <input name="street" autocomplete="address-line2" required placeholder="Street name"></label>
            <label class="field-label">Area / locality <input name="area" required placeholder="Area or locality"></label>
            <label class="field-label">City / town <input name="city" autocomplete="address-level2" required placeholder="City or town"></label>
            <label class="field-label">District <input name="district" required placeholder="District"></label>
            <label class="field-label">State / UT <input name="state" autocomplete="address-level1" required placeholder="State"></label>
            <label class="field-label">PIN code <input name="pin" inputmode="numeric" autocomplete="postal-code" required pattern="[0-9]{6}" maxlength="6" placeholder="6 digits"></label>
            <label class="field-label wide">Delivery instructions <textarea name="instructions" placeholder="Optional directions for the delivery team"></textarea></label>
          </div>
          <label class="consent-label"><input name="whatsapp_opt_in" type="checkbox" required> I agree to receive transactional WhatsApp messages about this order, including confirmation and status updates. This is not marketing consent.</label>
          <p class="error-message" id="checkout-error" role="alert"></p>
          <div class="checkout-actions">
            <button class="button button-primary full-button" type="submit">Place order <span aria-hidden="true">↗</span></button>
            <p class="whatsapp-send-notice">No payment is collected online. Your order is saved only after the server confirms it and returns an order ID.</p>
          </div>
        </form>
      </div>
      <aside class="checkout-summary">${checkoutSummaryMarkup(lines)}</aside>
    </div>
  `, '#checkout-form input[name="name"]');
}

function statusLabel(status) {
  return ({
    received: 'Order received',
    confirmed: 'Confirmed',
    preparing: 'Preparing',
    out_for_delivery: 'Out for delivery',
    delivered: 'Delivered',
    cancelled: 'Cancelled'
  })[status] || 'Status updated';
}

function trackingTimeline(order) {
  if (order.status === 'cancelled') {
    return `<div class="account-banner"><strong>Order cancelled</strong><br>The store will contact you if any follow-up is needed.</div>`;
  }
  const activeIndex = ORDER_STAGES.indexOf(order.status);
  const history = new Map((order.history || []).map((entry) => [entry.status, entry.created_at]));
  return `<div class="tracking-timeline" aria-label="Order progress">${ORDER_STAGES.map((stage, index) => {
    const time = history.get(stage);
    const active = index <= activeIndex;
    const timestamp = time ? new Date(time).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : 'Not reached';
    return `<div class="tracking-step ${active ? 'active' : ''}"><b>${statusLabel(stage)}</b><span>${escapeHtml(timestamp)}</span></div>`;
  }).join('')}</div>`;
}

function renderTrackingLookup(errorMessage = '') {
  openOverlay('tracking', `
    ${dialogHeader('ORDER TRACKING', 'Track your order')}
    <div class="account-content">
      <p class="form-disclaimer">Use the private tracking link in the WhatsApp confirmation. Your order ID is a reference; the private token in that link protects your order status.</p>
      <form class="checkout-form" id="track-lookup-form">
        <label class="field-label">Order ID <input name="order_code" required placeholder="ZAF-YYMMDD-XXXXXXXXXXXXXXXX" autocomplete="off"></label>
        <label class="field-label">Private tracking token <input name="tracking_token" required minlength="43" maxlength="43" autocomplete="off"></label>
        <p class="error-message" role="alert">${escapeHtml(errorMessage)}</p>
        <button class="button button-primary" type="submit">Track order</button>
      </form>
    </div>
  `, '#track-lookup-form input[name="order_code"]');
}

async function renderTracking(orderCode, token) {
  if (!orderCode || !token) {
    renderTrackingLookup();
    return;
  }
  openOverlay('tracking', `${dialogHeader('ORDER TRACKING', 'Checking your order')}<div class="dialog-content"><p>Loading secure order status…</p></div>`);
  if (!isSupabaseConfigured()) {
    renderTrackingLookup('Order tracking is not connected yet. Please use the private link again when the store is online.');
    return;
  }
  let client;
  try {
    client = await getSupabaseClient();
  } catch (error) {
    console.error('Supabase client library could not be loaded', error);
  }
  if (!client) {
    renderTrackingLookup('The secure tracking service could not be loaded. Check your connection and try again.');
    return;
  }
  const { data, error } = await client.functions.invoke('track-order', {
    body: { order_code: orderCode, tracking_token: token }
  });
  if (error || !data?.order) {
    renderTrackingLookup('We could not verify that tracking link. Check the order ID and private token in your WhatsApp message.');
    return;
  }
  const order = data.order;
  openOverlay('tracking', `
    ${dialogHeader('ORDER TRACKING', 'Your order progress')}
    <div class="confirmation">
      <div class="order-reference">${escapeHtml(order.order_code)}</div>
      <div class="account-banner"><strong>${escapeHtml(statusLabel(order.status))}</strong><br>Last updated ${escapeHtml(new Date(order.updated_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }))}</div>
      ${trackingTimeline(order)}
      <p class="form-disclaimer">For your privacy, this page shows order status only. It does not expose your address or phone number.</p>
      <div class="confirmation-actions"><a class="button button-primary" href="#shop" data-close-shop>Continue shopping <span aria-hidden="true">↗</span></a><button type="button" class="text-link light-link" data-track-another>Track another order</button></div>
    </div>
  `);
}

function renderOrderConfirmation(order) {
  const total = formatINR(order.total_minor / 100);
  openOverlay('confirmation', `
    ${dialogHeader('ORDER RECEIVED', 'Your order ID')}
    <div class="confirmation">
      <div class="confirmation-mark" aria-hidden="true">✓</div>
      <h2>ORDER RECEIVED.</h2>
      <p>The store has saved your order. Your order ID and private tracking link are below. WhatsApp confirmation is queued; no payment has been taken online.</p>
      <div class="order-reference">${escapeHtml(order.order_code)}</div>
      <div class="account-banner"><strong>Order total: ${total}</strong><br>Includes server-verified prices and delivery. Keep the private tracking link secure.</div>
      <div class="confirmation-actions"><a class="button button-primary" href="${escapeHtml(order.tracking_url)}" data-tracking-link>Track this order <span aria-hidden="true">↗</span></a><button class="text-link light-link" type="button" data-copy-tracking>Copy tracking link</button></div>
    </div>
  `);
}

function renderAccount(pushRoute = false) {
  if (pushRoute) { navigate('/track'); return; }
  renderTrackingLookup();
}

function variantEditorRow(variant = {}) {
  return `<div class="variant-editor-row" data-variant-row>
    <input type="hidden" name="variant_id" value="${escapeHtml(variant.id || '')}">
    <label class="field-label">SKU<input name="sku" required maxlength="80" value="${escapeHtml(variant.sku || '')}" placeholder="Unique SKU"></label>
    <label class="field-label">Pack label<input name="label" required maxlength="80" value="${escapeHtml(variant.label || '')}" placeholder="e.g. 500 g"></label>
    <label class="field-label">Weight (g)<input name="pack_grams" type="number" min="1" step="1" required value="${variant.pack_grams ?? ''}"></label>
    <label class="field-label">Price (₹)<input name="price_rupees" type="number" min="0.01" step="0.01" required value="${variant.price_minor != null ? (variant.price_minor / 100).toFixed(2) : ''}"></label>
    <label class="field-label">Stock (packs)<input name="stock_qty" type="number" min="0" step="1" required value="${variant.stock_qty ?? 0}"></label>
    <label class="consent-label"><input name="is_active" type="checkbox" ${variant.is_active ? 'checked' : ''}> Available</label>
    <button class="text-link light-link" type="button" data-remove-variant>${variant.id ? 'Archive pack' : 'Remove pack'}</button>
  </div>`;
}

function productEditorMarkup(product = null) {
  const variants = product?.product_variants?.length ? product.product_variants : [{}];
  return `<form class="product-editor" id="product-form" data-product-id="${escapeHtml(product?.id || '')}">
    <div class="checkout-grid">
      <label class="field-label">Product name<input name="name" required minlength="2" maxlength="120" value="${escapeHtml(product?.name || '')}"></label>
      <label class="field-label">URL slug<input name="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" maxlength="140" value="${escapeHtml(product?.slug || '')}" placeholder="e.g. smoky-grill"></label>
      <label class="field-label">Flavour / category<input name="category" required maxlength="80" value="${escapeHtml(product?.category || '')}"></label>
      <label class="field-label">Image URL (HTTPS)<input name="image_url" type="url" value="${escapeHtml(product?.image_url || '')}" placeholder="https://..."></label>
      <label class="field-label wide">Description<textarea name="description" maxlength="2000">${escapeHtml(product?.description || '')}</textarea></label>
      <label class="field-label wide">Ingredients<textarea name="ingredients" maxlength="4000" ${product?.is_active ? 'required' : ''}>${escapeHtml(product?.ingredients || '')}</textarea></label>
      <label class="field-label wide">Allergen information<textarea name="allergen_info" maxlength="1000" ${product?.is_active ? 'required' : ''}>${escapeHtml(product?.allergen_info || '')}</textarea></label>
      <label class="field-label wide">Nutrition information<textarea name="nutrition_info" maxlength="2000">${escapeHtml(product?.nutrition_info || '')}</textarea></label>
      <label class="field-label wide">Storage instructions<textarea name="storage_instructions" maxlength="1000" ${product?.is_active ? 'required' : ''}>${escapeHtml(product?.storage_instructions || '')}</textarea></label>
      <label class="field-label wide">Cooking instructions<textarea name="cooking_instructions" maxlength="2000" ${product?.is_active ? 'required' : ''}>${escapeHtml(product?.cooking_instructions || '')}</textarea></label>
      <label class="field-label">Sort order<input name="sort_order" type="number" step="1" value="${product?.sort_order ?? 0}"></label>
      <label class="consent-label"><input name="is_active" type="checkbox" ${product?.is_active ? 'checked' : ''}> Publish in catalogue</label>
    </div>
    <h4>Pack variants and live stock</h4>
    <div class="variant-editor-list" id="variant-editor-list">${variants.map(variantEditorRow).join('')}</div>
    <div class="admin-form-actions"><button type="button" class="button button-outline" data-add-variant>Add pack size</button><button type="submit" class="button button-primary">Save product</button><button type="button" class="text-link light-link" data-cancel-product>Cancel</button></div>
    <p class="form-disclaimer">Only published products with an active pack and positive stock appear in the customer catalogue.</p>
  </form>`;
}

function allowedNextStatuses(status) {
  const next = {
    received: ['confirmed', 'cancelled'],
    confirmed: ['preparing', 'cancelled'],
    preparing: ['out_for_delivery', 'cancelled'],
    out_for_delivery: ['delivered'],
    delivered: [],
    cancelled: []
  };
  return [status, ...(next[status] || [])];
}

function subscribeAdmin(client) {
  if (adminChannel) return;
  adminChannel = client.channel('zaff-orders-live')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, (payload) => {
      if (payload.eventType === 'INSERT') ordersPage = 0;
      if (cleanPath(location.pathname) === '/admin') refreshAdminSafely();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, () => {
      if (cleanPath(location.pathname) === '/admin') refreshAdminSafely();
      refreshCatalog();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'product_variants' }, () => {
      if (cleanPath(location.pathname) === '/admin') refreshAdminSafely();
      refreshCatalog();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'notification_outbox' }, () => {
      if (cleanPath(location.pathname) === '/admin') refreshAdminSafely();
    })
    .subscribe();
}

function hasUnsavedAdminDraft() {
  return [...dialog.querySelectorAll('#product-form, #settings-form')]
    .some((form) => form.dataset.dirty === 'true');
}

function refreshAdminSafely() {
  if (hasUnsavedAdminDraft()) {
    showToast('Store data changed while you were editing. Save your work, then refresh to see updates.');
    return;
  }
  void renderAdmin();
}

async function renderAdmin(message = '') {
  if (!isSupabaseConfigured()) {
    openOverlay('admin', `${dialogHeader('ZAFF ORDERS', 'Set up the store backend')}<div class="admin-content"><div class="admin-banner"><strong>Admin access is disabled.</strong><br>Configure the public Supabase URL and anon key, deploy the migration and functions, and add an admin user before signing in.</div></div>`);
    return;
  }
  let client;
  try {
    client = await getSupabaseClient();
  } catch (error) {
    console.error('Supabase client library could not be loaded', error);
  }
  if (!client) {
    openOverlay('admin', `${dialogHeader('ZAFF ORDERS', 'Admin sign-in unavailable')}<div class="admin-content"><p class="error-message">The secure store client is unavailable. Check your connection and try again.</p><button class="button button-primary" type="button" data-admin-refresh>Try again</button></div>`);
    return;
  }
  const { data: sessionData, error: sessionError } = await client.auth.getSession();
  if (sessionError) {
    openOverlay('admin', `${dialogHeader('ZAFF ORDERS', 'Admin sign-in unavailable')}<div class="admin-content"><p class="error-message">${escapeHtml(sessionError.message)}</p></div>`);
    return;
  }
  const session = sessionData.session;
  if (!session) {
    openOverlay('admin', `
      ${dialogHeader('ZAFF ORDERS', 'Staff sign-in')}
      <div class="admin-content"><p class="admin-banner">Sign in with an account that an owner has explicitly added to the store admin allowlist.</p>
        <form class="checkout-form" id="admin-login">
          <label class="field-label">Email<input name="email" type="email" required autocomplete="username"></label>
          <label class="field-label">Password<input name="password" type="password" required autocomplete="current-password"></label>
          <p class="error-message" id="admin-error" role="alert">${escapeHtml(message)}</p>
          <button class="button button-primary" type="submit">Sign in</button>
        </form>
      </div>
    `);
    return;
  }
  const { data: adminRole, error: roleError } = await client.from('admin_users')
    .select('user_id').eq('user_id', session.user.id).maybeSingle();
  if (roleError) {
    openOverlay('admin', `${dialogHeader('ZAFF ORDERS', 'Access could not be verified')}<div class="admin-content"><div class="admin-banner">The store could not verify this account's access. Check your connection and try again.</div><button class="button button-primary" type="button" data-admin-refresh>Try again</button></div>`);
    return;
  }
  if (!adminRole) {
    await client.auth.signOut();
    openOverlay('admin', `${dialogHeader('ZAFF ORDERS', 'Access not authorized')}<div class="admin-content"><div class="admin-banner"><strong>This account is not on the store admin allowlist.</strong><br>Ask the store owner to grant access, then sign in with the authorized account.</div></div>`);
    return;
  }

  const [ordersResult, productsResult, settingsResult, noticesResult] = await Promise.all([
    client.from('orders').select('id,order_code,customer_name,phone_e164,address,status,subtotal_minor,delivery_minor,total_minor,created_at,updated_at,order_items(product_name,variant_label,sku,quantity,unit_price_minor,line_total_minor)', { count: 'exact' }).order('created_at', { ascending: false }).range(ordersPage * 50, ordersPage * 50 + 49),
    client.from('products').select('id,slug,name,category,description,ingredients,allergen_info,nutrition_info,storage_instructions,cooking_instructions,image_url,is_active,sort_order,product_variants(id,sku,label,pack_grams,price_minor,stock_qty,is_active)').order('sort_order').order('name'),
    client.from('store_settings').select('orders_enabled,delivery_fee_minor,free_delivery_threshold_minor,allowed_pin_codes').eq('id', 1).single(),
    client.from('notification_outbox').select('id,order_id,event_type,order_status,status,attempt_count,last_error,created_at').in('status', ['pending', 'failed', 'processing']).order('created_at', { ascending: false }).limit(20)
  ]);
  const failures = [ordersResult.error, productsResult.error, settingsResult.error, noticesResult.error].filter(Boolean);
  if (failures.length) {
    openOverlay('admin', `${dialogHeader('ZAFF ORDERS', 'Dashboard data unavailable')}<div class="admin-content"><div class="admin-banner"><strong>Unable to load all store data.</strong><br>${escapeHtml(failures[0].message)}</div><button class="button button-primary" type="button" data-admin-refresh>Try again</button></div>`);
    return;
  }

  const orders = ordersResult.data || [];
  const adminProducts = productsResult.data || [];
  const settings = settingsResult.data;
  const notices = noticesResult.data || [];
  const totalOrders = ordersResult.count || 0;
  const orderPageCount = Math.max(1, Math.ceil(totalOrders / 50));
  const orderRows = orders.length ? orders.map((order) => {
    const options = allowedNextStatuses(order.status).map((status) => `<option value="${status}" ${status === order.status ? 'selected' : ''}>${escapeHtml(statusLabel(status))}</option>`).join('');
    const lines = (order.order_items || []).map((item) => `${escapeHtml(item.product_name)} · ${escapeHtml(item.variant_label)} × ${escapeHtml(item.quantity)}`).join('<br>');
    const address = order.address || {};
    return `<tr><td><strong>${escapeHtml(order.order_code)}</strong><br>${escapeHtml(new Date(order.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }))}</td><td>${escapeHtml(order.customer_name)}<br><a href="tel:${escapeHtml(order.phone_e164)}">${escapeHtml(order.phone_e164)}</a></td><td>${lines}<br><strong>${formatINR(order.total_minor / 100)}</strong></td><td>${escapeHtml([address.house, address.street, address.area, address.city, address.pin].filter(Boolean).join(', '))}</td><td><div class="admin-status-actions"><select aria-label="Status for ${escapeHtml(order.order_code)}" data-current-status="${escapeHtml(order.status)}" data-status-select="${escapeHtml(order.id)}">${options}</select><button type="button" class="button button-outline" data-save-status="${escapeHtml(order.id)}">Update</button></div></td></tr>`;
  }).join('') : '<tr><td colspan="5">No orders have been placed yet.</td></tr>';
  const productRows = adminProducts.length ? adminProducts.map((product) => {
    const variants = product.product_variants || [];
    return `<tr><td><strong>${escapeHtml(product.name)}</strong><br>${escapeHtml(product.slug)}</td><td>${escapeHtml(product.category)}</td><td>${variants.map((variant) => `${escapeHtml(variant.label)} · ${formatINR(variant.price_minor / 100)} · stock ${variant.stock_qty}`).join('<br>') || 'No packs'}</td><td>${product.is_active ? 'Published' : 'Hidden'}</td><td><button class="button button-outline" type="button" data-edit-product="${escapeHtml(product.id)}">Edit</button></td></tr>`;
  }).join('') : '<tr><td colspan="5">No products yet. Add verified products to publish them.</td></tr>';
  const notificationRows = notices.length ? notices.map((notice) => `<tr><td>${escapeHtml(notice.order_id)}</td><td>${escapeHtml(notice.event_type.replaceAll('_', ' '))} · ${escapeHtml(statusLabel(notice.order_status))}</td><td>${escapeHtml(notice.status)} · attempt ${notice.attempt_count}<br>${escapeHtml(notice.last_error || '')}</td></tr>`).join('') : '<tr><td colspan="3">No notifications waiting for delivery.</td></tr>';
  const productToEdit = adminProducts.find((product) => product.id === dialog.dataset.editProduct) || null;

  openOverlay('admin', `
    ${dialogHeader('ZAFF ORDERS · OPERATIONS', 'Orders and catalogue')}
    <div class="admin-content">
      <div class="admin-topbar"><p>Signed in as ${escapeHtml(session.user.email || 'store staff')} · orders update live</p><button class="button button-outline" type="button" data-admin-refresh>Refresh</button><button class="text-link light-link" type="button" data-admin-signout>Sign out</button></div>
      ${message ? `<p class="admin-banner" role="status">${escapeHtml(message)}</p>` : ''}
      <div class="admin-metrics"><div class="admin-metric"><span>Total orders</span><strong>${totalOrders}</strong></div><div class="admin-metric"><span>Awaiting fulfillment on this page</span><strong>${orders.filter((order) => !['delivered', 'cancelled'].includes(order.status)).length}</strong></div><div class="admin-metric"><span>Published products</span><strong>${adminProducts.filter((product) => product.is_active).length}</strong></div><div class="admin-metric"><span>WhatsApp queue</span><strong>${notices.length}</strong></div></div>
      <h3 class="account-section-title">Live orders</h3><div class="admin-table-wrap"><table class="admin-table admin-orders-table"><thead><tr><th>Order</th><th>Customer</th><th>Items / total</th><th>Delivery address</th><th>Status</th></tr></thead><tbody>${orderRows}</tbody></table></div>
      <div class="admin-pagination"><button class="button button-outline" type="button" data-orders-page="-1" ${ordersPage <= 0 ? 'disabled' : ''}>Newer orders</button><span>Page ${ordersPage + 1} of ${orderPageCount}</span><button class="button button-outline" type="button" data-orders-page="1" ${ordersPage >= orderPageCount - 1 ? 'disabled' : ''}>Older orders</button></div>
      <h3 class="account-section-title">Store and delivery settings</h3>
      <form class="checkout-form admin-settings-form" id="settings-form">
        <label class="consent-label"><input name="orders_enabled" type="checkbox" ${settings.orders_enabled ? 'checked' : ''}> Accept new orders (requires live Meta config and delivery rules)</label>
        <div class="checkout-grid">
          <label class="field-label">Delivery fee (₹)<input name="delivery_fee" type="number" min="0" step="0.01" required value="${settings.delivery_fee_minor == null ? '' : (settings.delivery_fee_minor / 100).toFixed(2)}"></label>
          <label class="field-label">Free delivery from (₹)<input name="free_threshold" type="number" min="0.01" step="0.01" value="${settings.free_delivery_threshold_minor == null ? '' : (settings.free_delivery_threshold_minor / 100).toFixed(2)}"></label>
          <label class="field-label wide">Allowed 6-digit PIN codes (one per line)<textarea name="pin_codes" required>${escapeHtml((settings.allowed_pin_codes || []).join('\n'))}</textarea></label>
        </div>
        <button class="button button-primary" type="submit">Save store settings</button>
      </form>
      <h3 class="account-section-title">Catalogue management</h3>
      <p class="form-disclaimer">Only add verified product, ingredient/allergen, price, pack, and stock information. Products remain hidden until explicitly published and stocked.</p>
      <div class="admin-form-actions"><button class="button button-primary" type="button" data-new-product>Add product</button></div>
      <div id="product-editor-container">${productEditorMarkup(productToEdit)}</div>
      <div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Product</th><th>Flavour</th><th>Packs / prices / stock</th><th>Visibility</th><th></th></tr></thead><tbody>${productRows}</tbody></table></div>
      <h3 class="account-section-title">WhatsApp notification queue</h3><div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Order</th><th>Event</th><th>Delivery attempt</th></tr></thead><tbody>${notificationRows}</tbody></table></div>
    </div>
  `);
  dialog.dataset.editProduct = productToEdit?.id || '';
  subscribeAdmin(client);
}

function renderRoute() {
  const path = cleanPath(location.pathname);
  if (path === '/') {
    document.title = 'SMAT Chicken — Find Your Flavour';
    closeOverlayOnly();
    return;
  }
  if (path.startsWith('/products/')) {
    const slug = path.slice('/products/'.length);
    const product = productBySlug(slug);
    if (product) {
      document.title = `${product.name} | SMAT Chicken`;
      renderProductDetail(product);
    } else {
      document.title = 'Product not found | SMAT Chicken';
      openOverlay('not-found', `${dialogHeader('PRODUCT', 'Not found')}<div class="dialog-content"><p>This product is not currently available in the store catalogue.</p><a class="button button-primary" href="#shop" data-close-shop>Explore the range</a></div>`);
    }
    return;
  }
  if (path === '/cart') { document.title = 'Your bag | SMAT Chicken'; renderCart(false); return; }
  if (path === '/checkout') { document.title = 'Checkout | SMAT Chicken'; openCheckout(false); return; }
  if (path === '/account' || path === '/track') { document.title = 'Track an order | SMAT Chicken'; renderAccount(false); return; }
  if (path.startsWith('/track/')) {
    const [orderCode, token] = path.slice('/track/'.length).split('/');
    document.title = 'Order tracking | SMAT Chicken';
    void renderTracking(orderCode, token);
    return;
  }
  if (path === '/admin') { document.title = 'Zaff Orders | SMAT Chicken'; void renderAdmin(); return; }
  if (path.startsWith('/orders/')) { document.title = 'Track an order | SMAT Chicken'; renderAccount(false); return; }
  document.title = 'SMAT Chicken — Find Your Flavour';
  closeOverlayOnly();
}

function checkoutDetails(form) {
  const formData = new FormData(form);
  const customer = {
    name: String(formData.get('name') || '').trim(),
    mobile: String(formData.get('mobile') || '').trim()
  };
  const address = {
    house: String(formData.get('house') || '').trim(),
    street: String(formData.get('street') || '').trim(),
    area: String(formData.get('area') || '').trim(),
    city: String(formData.get('city') || '').trim(),
    district: String(formData.get('district') || '').trim(),
    state: String(formData.get('state') || '').trim(),
    pin: String(formData.get('pin') || '').trim(),
    instructions: String(formData.get('instructions') || '').trim()
  };
  const lines = getCartLines();
  return { customer, address, lines, whatsappOptIn: formData.get('whatsapp_opt_in') === 'on' };
}

async function onCheckoutSubmit(form) {
  const error = document.getElementById('checkout-error');
  error.textContent = '';
  const mobile = form.elements.namedItem('mobile');
  const pin = form.elements.namedItem('pin');
  if (mobile && !/^\+[1-9]\d{7,14}$/.test(mobile.value.replace(/\s+/g, ''))) {
    mobile.setCustomValidity('Include a valid country code, for example +91.');
  } else if (mobile) mobile.setCustomValidity('');
  if (pin && !/^\d{6}$/.test(pin.value.trim())) {
    pin.setCustomValidity('Enter a 6-digit PIN code.');
  } else if (pin) pin.setCustomValidity('');
  if (!form.reportValidity()) return;
  const details = checkoutDetails(form);
  if (!details.lines.length) {
    error.textContent = 'Your bag is empty. Add a flavour before placing an order.';
    return;
  }
  if (!details.whatsappOptIn || !orderingAvailable) {
    error.textContent = 'WhatsApp consent is required, and the store must be configured before checkout.';
    return;
  }
  const submitButton = form.querySelector('button[type="submit"]');
  submitButton.disabled = true;
  submitButton.textContent = 'Submitting securely…';
  try {
    const client = await getSupabaseClient();
    if (!client) throw new Error('ordering_not_configured');
    const { data, error: requestError } = await client.functions.invoke('create-order', {
      body: {
        request_id: checkoutRequestId || (checkoutRequestId = crypto.randomUUID()),
        customer: {
          name: details.customer.name,
          phone: details.customer.mobile.replace(/\s+/g, '')
        },
        address: details.address,
        items: details.lines.map((line) => ({
          variant_id: line.variant.id,
          quantity: line.quantity
        })),
        whatsapp_opt_in: details.whatsappOptIn
      }
    });
    if (requestError || data?.error) {
      let code = data?.error;
      try {
        const response = requestError?.context;
        if (response && typeof response.json === 'function') code = (await response.json()).error || code;
      } catch {
        code = code || 'order_creation_failed';
      }
      const messages = {
        ordering_not_configured: 'The store is not accepting orders yet. Your details were not saved.',
        delivery_unavailable: 'The store does not currently deliver to this PIN code.',
        item_unavailable: 'A pack in your bag is no longer available in the requested quantity. Please review your bag.',
        invalid_order_details: 'Check the customer and delivery details and try again.',
        invalid_order_items: 'One or more items are invalid. Please refresh the catalogue and try again.'
      };
      error.textContent = messages[code] || 'We could not place the order. Please try again; contact the store if the issue continues.';
      return;
    }
    const orderCode = String(data.order_code || '');
    const token = String(data.tracking_token || '');
    if (!/^ZAF-\d{6}-[A-F0-9]{16}$/.test(orderCode) || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
      throw new Error('The server returned an invalid order confirmation.');
    }
    const trackingUrl = `${location.origin}/track/${encodeURIComponent(orderCode)}/${encodeURIComponent(token)}`;
    clearCart();
    checkoutRequestId = null;
    renderOrderConfirmation({ ...data, order_code: orderCode, tracking_url: trackingUrl });
    announce(`Order received. Your order ID is ${orderCode}.`);
  } catch (requestError) {
    console.error('Order submission failed', requestError);
    error.textContent = 'We could not reach the secure order service. Your order was not confirmed; please try again.';
  } finally {
    if (document.contains(submitButton)) {
      submitButton.disabled = false;
      submitButton.innerHTML = 'Place order <span aria-hidden="true">↗</span>';
    }
  }
}

async function submitAdminLogin(form) {
  const error = document.getElementById('admin-error');
  error.textContent = '';
  const client = await getSupabaseClient();
  if (!client) {
    error.textContent = 'Supabase is not configured.';
    return;
  }
  const data = new FormData(form);
  const { error: signInError } = await client.auth.signInWithPassword({
    email: String(data.get('email') || '').trim(),
    password: String(data.get('password') || '')
  });
  if (signInError) {
    error.textContent = 'Sign-in failed. Check your credentials or ask the owner to verify access.';
    return;
  }
  await renderAdmin();
}

async function submitProduct(form) {
  const client = await getSupabaseClient();
  if (!client) return showToast('Supabase is not configured.');
  const name = String(new FormData(form).get('name') || '').trim();
  const slug = String(new FormData(form).get('slug') || '').trim();
  const imageUrl = String(new FormData(form).get('image_url') || '').trim();
  if (imageUrl && !imageUrl.startsWith('https://')) {
    showToast('Product image URLs must use HTTPS.');
    return;
  }
  const variantRows = [...form.querySelectorAll('[data-variant-row]')];
  if (!variantRows.length || variantRows.length > 20) {
    showToast('Add between 1 and 20 pack variants.');
    return;
  }
  const variants = variantRows.map((row) => {
    const read = (field) => row.querySelector(`[name="${field}"]`);
    const price = Number(read('price_rupees').value);
    return {
      ...(read('variant_id').value ? { id: read('variant_id').value } : {}),
      sku: read('sku').value.trim(),
      label: read('label').value.trim(),
      pack_grams: Number(read('pack_grams').value),
      price_minor: Math.round(price * 100),
      stock_qty: Number(read('stock_qty').value),
      is_active: read('is_active').checked
    };
  });
  if (new Set(variants.map((variant) => variant.sku)).size !== variants.length) {
    showToast('Each pack variant needs a unique SKU.');
    return;
  }
  const product = {
    ...(form.dataset.productId ? { id: form.dataset.productId } : {}),
    name,
    slug,
    category: String(new FormData(form).get('category') || '').trim(),
    description: String(new FormData(form).get('description') || '').trim(),
    ingredients: String(new FormData(form).get('ingredients') || '').trim(),
    allergen_info: String(new FormData(form).get('allergen_info') || '').trim(),
    nutrition_info: String(new FormData(form).get('nutrition_info') || '').trim(),
    storage_instructions: String(new FormData(form).get('storage_instructions') || '').trim(),
    cooking_instructions: String(new FormData(form).get('cooking_instructions') || '').trim(),
    image_url: imageUrl || null,
    is_active: form.querySelector('input[name="is_active"]').checked,
    sort_order: Number(new FormData(form).get('sort_order') || 0)
  };
  const { error } = await client.rpc('save_product', {
    p_product: product,
    p_variants: variants
  });
  if (error) {
    console.error('Product save failed', error.code);
    showToast('Product was not saved. Check the fields, SKU uniqueness, and admin permissions.');
    return;
  }
  await refreshCatalog();
  await renderAdmin('Product saved.');
}

async function submitStoreSettings(form) {
  const client = await getSupabaseClient();
  if (!client) return showToast('Supabase is not configured.');
  const formData = new FormData(form);
  const deliveryFee = Number(formData.get('delivery_fee'));
  const freeThreshold = String(formData.get('free_threshold') || '').trim();
  const deliveryFeeMinor = Math.round(deliveryFee * 100);
  const freeThresholdMinor = freeThreshold ? Math.round(Number(freeThreshold) * 100) : null;
  const pinCodes = [...new Set(String(formData.get('pin_codes') || '')
    .split(/\s+/).map((value) => value.trim()).filter(Boolean))];
  if (!Number.isFinite(deliveryFee) || !Number.isSafeInteger(deliveryFeeMinor) || deliveryFee < 0 ||
      (freeThreshold && (!Number.isFinite(Number(freeThreshold)) || !Number.isSafeInteger(freeThresholdMinor) || Number(freeThreshold) <= 0)) ||
      pinCodes.length === 0 || pinCodes.some((pin) => !/^\d{6}$/.test(pin))) {
    showToast('Enter a delivery fee, optional free-delivery threshold, and valid 6-digit PIN codes.');
    return;
  }
  const { error } = await client.from('store_settings').update({
    orders_enabled: form.elements.namedItem('orders_enabled').checked,
    delivery_fee_minor: deliveryFeeMinor,
    free_delivery_threshold_minor: freeThresholdMinor,
    allowed_pin_codes: pinCodes
  }).eq('id', 1);
  if (error) {
    console.error('Store settings update failed', error.code);
    showToast('Store settings were not saved. Check your admin access and values.');
    return;
  }
  const { data, error: statusError } = await client.functions.invoke('store-status', { body: {} });
  orderingAvailable = !statusError && data?.ordering_available === true;
  if (!orderingAvailable && formData.get('orders_enabled') === 'on') {
    const { error: disableError } = await client.from('store_settings')
      .update({ orders_enabled: false }).eq('id', 1);
    if (disableError) {
      console.error('Unable to keep order intake disabled', disableError.code);
      await renderAdmin('Settings were saved, but the store backend is not fully configured. The server will continue to reject orders.');
      return;
    }
  }
  await renderAdmin(orderingAvailable
    ? 'Store settings saved. New orders are enabled.'
    : 'Settings saved. Orders remain disabled until all backend and WhatsApp credentials are configured.');
}

async function updateOrderStatus(orderId) {
  const select = dialog.querySelector(`[data-status-select="${CSS.escape(orderId)}"]`);
  if (!select) return;
  if (select.value === select.dataset.currentStatus) {
    showToast('Choose a different order status before saving.');
    return;
  }
  const client = await getSupabaseClient();
  if (!client) return showToast('Supabase is not configured.');
  const { error } = await client.from('orders').update({ status: select.value }).eq('id', orderId);
  if (error) {
    console.error('Order status update failed', error.code);
    showToast('Status was not updated. Check that the selected transition is allowed.');
    return;
  }
  await renderAdmin('Order status saved. A WhatsApp update has been queued.');
}

async function loadStoreData() {
  if (!isSupabaseConfigured()) {
    replaceProducts([]);
    catalogLoaded = true;
    orderingAvailable = false;
    renderCatalogue();
    return;
  }
  try {
    const client = await getSupabaseClient();
    const [catalogResult, statusResult] = await Promise.all([
      client.from('public_product_catalog').select('*').order('sort_order').order('name'),
      client.functions.invoke('store-status', { body: {} })
    ]);
    catalogLoadError = Boolean(catalogResult.error);
    if (catalogResult.error) console.error('Catalog could not be loaded', catalogResult.error.code);
    replaceProducts(catalogResult.data || []);
    if (!catalogResult.error) hydrateCart();
    orderingAvailable = !statusResult.error && statusResult.data?.ordering_available === true;
    if (statusResult.error) console.error('Store status could not be loaded', statusResult.error.message);
  } catch (error) {
    console.error('Store data could not be loaded', error);
    replaceProducts([]);
    catalogLoadError = true;
    orderingAvailable = false;
  }
  catalogLoaded = true;
  renderCatalogue();
}

async function refreshCatalog() {
  if (!isSupabaseConfigured()) return;
  const client = await getSupabaseClient();
  if (!client) return;
  const { data, error } = await client.from('public_product_catalog').select('*').order('sort_order').order('name');
  catalogLoadError = Boolean(error);
  if (error) {
    console.error('Catalog refresh failed', error.code);
  } else {
    replaceProducts(data || []);
    hydrateCart();
  }
  catalogLoaded = true;
  renderCatalogue();
}

function initEvents() {
  document.querySelectorAll('.cart-trigger').forEach((button) => button.addEventListener('click', () => navigate('/cart')));
  document.querySelectorAll('.account-trigger').forEach((button) => button.addEventListener('click', () => navigate('/account')));
  document.querySelector('.search-trigger')?.addEventListener('click', () => {
    document.getElementById('shop')?.scrollIntoView({ behavior: REDUCED.matches ? 'auto' : 'smooth' });
    window.setTimeout(() => searchInput?.focus({ preventScroll: true }), REDUCED.matches ? 0 : 450);
  });

  menuTrigger?.addEventListener('click', () => {
    const expanded = menuTrigger.getAttribute('aria-expanded') === 'true';
    menuTrigger.setAttribute('aria-expanded', String(!expanded));
    menuTrigger.setAttribute('aria-label', expanded ? 'Open navigation menu' : 'Close navigation menu');
    mobileMenu.hidden = expanded;
  });
  mobileMenu?.addEventListener('click', (event) => {
    if (event.target.closest('a')) closeMobileMenu();
  });

  document.querySelectorAll('[data-category-link]').forEach((link) => link.addEventListener('click', () => {
    updateFilter(link.dataset.categoryLink);
    closeMobileMenu();
  }));

  document.getElementById('collection-filters')?.addEventListener('click', (event) => {
    const chip = event.target.closest('[data-filter]');
    if (chip) updateFilter(chip.dataset.filter);
  });
  searchInput?.addEventListener('input', renderCatalogue);
  sortSelect?.addEventListener('change', renderCatalogue);
  showAllButton?.addEventListener('click', () => { expandedCatalogue = !expandedCatalogue; renderCatalogue(); });

  document.addEventListener('click', (event) => {
    const productRoute = event.target.closest('[data-product-route]');
    if (productRoute) {
      event.preventDefault();
      const product = productBySlug(productRoute.dataset.productRoute);
      if (product) openProduct(product, true);
      return;
    }
    const routeLink = event.target.closest('[data-route]');
    if (routeLink) {
      event.preventDefault();
      closeMobileMenu();
      navigate(routeLink.dataset.route);
      return;
    }
    const closeShop = event.target.closest('[data-close-shop]');
    if (closeShop) {
      event.preventDefault();
      closeMobileMenu();
      dismissOverlay();
      document.getElementById('shop')?.scrollIntoView({ behavior: REDUCED.matches ? 'auto' : 'smooth' });
      return;
    }
    if (event.target.closest('[data-close-view]') || event.target.classList.contains('overlay-scrim')) {
      dismissOverlay();
      return;
    }
    if (event.target.closest('[data-open-cart]')) { navigate('/cart'); return; }
    if (event.target.closest('[data-go-checkout]')) { navigate('/checkout'); return; }
    if (event.target.closest('[data-open-account]')) { navigate('/account'); return; }
    if (event.target.closest('[data-track-another]')) { navigate('/track'); return; }
    if (event.target.closest('[data-copy-tracking]')) {
      const link = dialog.querySelector('[data-tracking-link]')?.href;
      if (!link || !navigator.clipboard) {
        showToast('Copy the tracking link from the button above.');
        return;
      }
      void navigator.clipboard.writeText(link)
        .then(() => showToast('Private tracking link copied.'))
        .catch(() => showToast('Copy the tracking link from the button above.'));
      return;
    }
    if (event.target.closest('[data-reload-catalog]')) { void loadStoreData(); return; }
    if (event.target.closest('[data-admin-refresh]')) { refreshAdminSafely(); return; }
    const ordersPageButton = event.target.closest('[data-orders-page]');
    if (ordersPageButton) {
      if (hasUnsavedAdminDraft()) {
        showToast('Save or cancel your catalogue/settings changes before changing order pages.');
        return;
      }
      ordersPage = Math.max(0, ordersPage + Number(ordersPageButton.dataset.ordersPage));
      void renderAdmin();
      return;
    }
    if (event.target.closest('[data-admin-signout]')) {
      void getSupabaseClient().then(async (client) => {
        await client?.auth.signOut();
        if (client && adminChannel) {
          await client.removeChannel(adminChannel);
          adminChannel = null;
        }
        await renderAdmin();
      });
      return;
    }
    if (event.target.closest('[data-new-product]')) {
      if (hasUnsavedAdminDraft()) {
        showToast('Save or cancel your current catalogue/settings changes first.');
        return;
      }
      dialog.dataset.editProduct = '';
      void renderAdmin();
      return;
    }
    const editProduct = event.target.closest('[data-edit-product]');
    if (editProduct) {
      if (hasUnsavedAdminDraft()) {
        showToast('Save or cancel your current catalogue/settings changes first.');
        return;
      }
      dialog.dataset.editProduct = editProduct.dataset.editProduct;
      void renderAdmin();
      return;
    }
    if (event.target.closest('[data-cancel-product]')) {
      dialog.dataset.editProduct = '';
      void renderAdmin();
      return;
    }
    if (event.target.closest('[data-add-variant]')) {
      document.getElementById('variant-editor-list')?.insertAdjacentHTML('beforeend', variantEditorRow());
      dialog.querySelector('#product-form').dataset.dirty = 'true';
      return;
    }
    const removeVariant = event.target.closest('[data-remove-variant]');
    if (removeVariant) {
      const rows = dialog.querySelectorAll('[data-variant-row]');
      const row = removeVariant.closest('[data-variant-row]');
      dialog.querySelector('#product-form').dataset.dirty = 'true';
      if (row.querySelector('[name="variant_id"]').value) {
        row.querySelector('[name="is_active"]').checked = false;
        showToast('Pack will be hidden after you save the product.');
      } else if (rows.length > 1) {
        row.remove();
      } else {
        showToast('A product must have at least one pack variant.');
      }
      return;
    }
    const saveStatus = event.target.closest('[data-save-status]');
    if (saveStatus) { void updateOrderStatus(saveStatus.dataset.saveStatus); return; }

    const openProductButton = event.target.closest('[data-open-product]');
    if (openProductButton) {
      openProduct(productById(openProductButton.dataset.openProduct), true);
      return;
    }
    const quickAddButton = event.target.closest('[data-quick-add]');
    if (quickAddButton) {
      const result = addToCart(quickAddButton.dataset.quickAdd, quickAddButton.dataset.variant, 1);
      if (result.ok) showToast(`${result.product.name} · ${result.variant.label} added to your bag.`, true);
      return;
    }
    const wishlistButton = event.target.closest('[data-wishlist]');
    if (wishlistButton) {
      const result = toggleWishlist(wishlistButton.dataset.wishlist);
      renderCatalogue();
      showToast(result.saved ? 'Saved to your wishlist.' : 'Removed from your wishlist.');
      return;
    }
    const clear = event.target.closest('[data-clear-cart]');
    if (clear) { clearCart(); showToast('Your bag has been cleared.'); return; }
    const removeLine = event.target.closest('[data-remove-line]');
    if (removeLine) {
      const line = removeLine.closest('.cart-line');
      removeCartLine(line.dataset.productId, line.dataset.variantId);
      showToast('Item removed from your bag.');
      return;
    }
    const qtyButton = event.target.closest('[data-cart-qty]');
    if (qtyButton) {
      const line = qtyButton.closest('.cart-line');
      const current = getCartLines().find((item) => item.product.id === line.dataset.productId && item.variant.id === line.dataset.variantId)?.quantity || 1;
      const next = qtyButton.dataset.cartQty === 'plus' ? current + 1 : current - 1;
      setCartQuantity(line.dataset.productId, line.dataset.variantId, next);
      return;
    }
    const detailQtyButton = event.target.closest('[data-detail-qty]');
    if (detailQtyButton) {
      detailQuantity = Math.max(1, Math.min(99, detailQuantity + (detailQtyButton.dataset.detailQty === 'plus' ? 1 : -1)));
      const counter = document.getElementById('detail-quantity');
      if (counter) counter.textContent = String(detailQuantity);
      return;
    }
    const addDetail = event.target.closest('[data-detail-add]');
    if (addDetail) {
      const variant = document.getElementById('detail-variant')?.value || detailVariant;
      const result = addToCart(addDetail.dataset.detailAdd, variant, detailQuantity);
      if (result.ok) showToast(`${result.quantity} × ${result.product.name} added to your bag.`, true);
      return;
    }
  });

  dialog.addEventListener('change', (event) => {
    if (event.target.id === 'detail-variant') {
      const product = productById(dialog.dataset.productId);
      detailVariant = event.target.value;
      const variant = variantFor(product, detailVariant);
      const price = document.getElementById('detail-price');
      if (price && variant) price.innerHTML = `${formatINR(variant.price)} <small>per pack</small>`;
    }
    if (event.target.matches('#product-form > .checkout-grid input[name="is_active"]')) {
      dialog.querySelectorAll('#product-form textarea[name="ingredients"], #product-form textarea[name="allergen_info"], #product-form textarea[name="storage_instructions"], #product-form textarea[name="cooking_instructions"]')
        .forEach((input) => { input.required = event.target.checked; });
    }
  });

  dialog.addEventListener('input', (event) => {
    if (event.target.closest('#checkout-form')) checkoutRequestId = null;
    const adminForm = event.target.closest('#product-form, #settings-form');
    if (adminForm) adminForm.dataset.dirty = 'true';
  });

  dialog.addEventListener('change', (event) => {
    if (event.target.closest('#checkout-form')) checkoutRequestId = null;
    const adminForm = event.target.closest('#product-form, #settings-form');
    if (adminForm) adminForm.dataset.dirty = 'true';
  });

  dialog.addEventListener('submit', (event) => {
    if (event.target.id === 'checkout-form') {
      event.preventDefault();
      void onCheckoutSubmit(event.target);
    } else if (event.target.id === 'track-lookup-form') {
      event.preventDefault();
      if (!event.target.reportValidity()) return;
      const formData = new FormData(event.target);
      const code = String(formData.get('order_code') || '').trim().toUpperCase();
      const token = String(formData.get('tracking_token') || '').trim();
      navigate(`/track/${encodeURIComponent(code)}/${encodeURIComponent(token)}`);
    } else if (event.target.id === 'admin-login') {
      event.preventDefault();
      void submitAdminLogin(event.target);
    } else if (event.target.id === 'product-form') {
      event.preventDefault();
      if (event.target.reportValidity()) void submitProduct(event.target);
    } else if (event.target.id === 'settings-form') {
      event.preventDefault();
      if (event.target.reportValidity()) void submitStoreSettings(event.target);
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (!overlay.hidden) dismissOverlay();
      if (!mobileMenu.hidden) closeMobileMenu();
    }
    if (event.key === 'Tab' && !overlay.hidden) trapFocus(event);
  });

  window.addEventListener('popstate', renderRoute);
}

function trapFocus(event) {
  const focusables = [...dialog.querySelectorAll('a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])')].filter((element) => element.offsetParent !== null);
  if (!focusables.length) { event.preventDefault(); dialog.focus(); return; }
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
}

function closeMobileMenu() {
  if (!mobileMenu || mobileMenu.hidden) return;
  mobileMenu.hidden = true;
  menuTrigger?.setAttribute('aria-expanded', 'false');
  menuTrigger?.setAttribute('aria-label', 'Open navigation menu');
}

function init() {
  document.getElementById('year').textContent = String(new Date().getFullYear());
  renderCatalogue();
  initEvents();
  subscribeCart(() => {
    setCartBadge();
    if (!overlay.hidden && overlay.dataset.kind === 'cart') {
      const focusKey = dialog.contains(document.activeElement) ? document.activeElement.dataset.focusKey : null;
      renderCart(false);
      if (focusKey) {
        const replacement = [...dialog.querySelectorAll('[data-focus-key]')].find((element) => element.dataset.focusKey === focusKey);
        (replacement || dialog.querySelector('.close-button'))?.focus({ preventScroll: true });
      }
    }
  });
  setCartBadge();
  initCinematic();
  void loadStoreData().then(() => renderRoute());
}

init();
