import { products, productById, productBySlug, variantFor, formatINR, categoryImage } from './catalog.js';
import {
  subscribeCart, getCartLines, getCartCount, getTotals, addToCart, setCartQuantity,
  removeCartLine, clearCart, getOrders, getOrder, saveDemoOrder, toggleWishlist,
  getWishlist, saveDemoAddress, getDemoAddress, getDemoDeliveryRules
} from './store.js';
import { initCinematic } from './cinematic.js';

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
let expandedCatalogue = false;
let previousFocus = null;
let toastTimer = 0;
let detailQuantity = 1;
let detailVariant = null;
let lastRoute = '/';
const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)');
const ORDER_STAGES = ['Order Confirmed', 'Preparing', 'Ready', 'Out for Delivery', 'Delivered'];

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
  const label = product.category === 'Ready to cook' ? 'READY TO COOK' : product.category.toUpperCase();
  const alt = `Concept ${product.category.toLowerCase()} food photograph used for ${product.name}; not an approved product image.`;
  return `
    <article class="product-card" data-category="${escapeHtml(product.category)}">
      <a class="product-visual" href="/products/${escapeHtml(product.slug)}" data-product-route="${escapeHtml(product.slug)}" aria-label="View ${escapeHtml(product.name)} details">
        <img src="${escapeHtml(product.image)}" alt="${escapeHtml(alt)}" loading="lazy" style="object-position:${escapeHtml(product.imagePosition)}">
        <span class="visual-shade" aria-hidden="true"></span>
        <span class="visual-label">${escapeHtml(label)}</span>
      </a>
      <button class="product-save ${saved ? 'is-saved' : ''}" type="button" data-wishlist="${escapeHtml(product.id)}" aria-label="${saved ? 'Remove' : 'Save'} ${escapeHtml(product.name)} ${saved ? 'from' : 'to'} wishlist" aria-pressed="${saved}">${saved ? '♥' : '♡'}</button>
      <div class="product-info">
        <div class="product-topline"><span>${escapeHtml(product.category)}</span><span>CONCEPT LISTING</span></div>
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
    list = list.filter((product) => product.featured);
  }

  const sort = sortSelect?.value || 'featured';
  if (sort === 'price-low') list.sort((a, b) => currentPrice(a) - currentPrice(b));
  if (sort === 'price-high') list.sort((a, b) => currentPrice(b) - currentPrice(a));
  if (sort === 'name') list.sort((a, b) => a.name.localeCompare(b.name));
  return list;
}

function renderCatalogue() {
  if (!grid) return;
  const list = filteredProducts();
  const queryActive = Boolean((searchInput?.value || '').trim());
  if (activeFilter === 'All' && !queryActive && !expandedCatalogue) {
    resultCount.textContent = `${list.length} favourites · ${products.length} total`;
  } else {
    resultCount.textContent = `${list.length} ${list.length === 1 ? 'product' : 'products'}`;
  }
  grid.innerHTML = list.length
    ? list.map(productCard).join('')
    : `<div class="catalogue-empty"><strong>Nothing on this shelf.</strong><p>Try another search or collection.</p></div>`;
  if (showAllButton) {
    const shouldShow = activeFilter === 'All' && !queryActive;
    showAllButton.hidden = !shouldShow;
    showAllButton.innerHTML = expandedCatalogue ? 'Show fewer favourites <span aria-hidden="true">↑</span>' : 'View the full range <span aria-hidden="true">↓</span>';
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
    document.title = 'SMAT Chicken — From Freezer to Fire';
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
  const images = [product.imagePosition, '50% 50%', '77% 50%'];
  const label = product.category === 'Ready to cook' ? 'READY TO COOK' : product.category;
  const galleryThumbs = images.map((position, index) => `
    <button type="button" class="detail-thumb ${index === 0 ? 'active' : ''}" data-gallery-crop="${escapeHtml(position)}" aria-label="View concept photo crop ${index + 1}" aria-pressed="${index === 0}">
      <img src="${escapeHtml(product.image)}" alt="" style="object-position:${escapeHtml(position)}">
    </button>`).join('');
  const variantOptions = product.variants.map((item) => `<option value="${escapeHtml(item.id)}" ${item.id === variant.id ? 'selected' : ''}>${escapeHtml(item.label)}</option>`).join('');
  const related = products.filter((item) => item.id !== product.id && item.category === product.category).slice(0, 2);
  openOverlay('product', `
    ${dialogHeader('PRODUCT DETAIL · CONCEPT', product.name)}
    <div class="product-detail-layout">
      <div class="detail-gallery">
        <div class="detail-main-image"><img id="detail-main-img" src="${escapeHtml(product.image)}" alt="Concept food photograph for ${escapeHtml(product.name)}; approved product photography not supplied." style="object-position:${escapeHtml(product.imagePosition)}"></div>
        <div class="detail-thumbs" aria-label="Concept photo crops">${galleryThumbs}</div>
      </div>
      <div class="detail-info">
        <div class="detail-category">${escapeHtml(label)} · DEMO LISTING</div>
        <h2>${escapeHtml(product.name)}</h2>
        <p class="detail-description">${escapeHtml(product.description)}</p>
        <div class="detail-price" id="detail-price">${formatINR(variant.price)} <small>illustrative demo price</small></div>
        <div class="detail-fields">
          <label class="field-label">Pack size / variant
            <select id="detail-variant">${variantOptions}</select>
          </label>
        </div>
        <div class="detail-quantity-row"><span>Quantity</span><div class="quantity-control" aria-label="Choose quantity"><button type="button" data-detail-qty="minus" aria-label="Decrease quantity">−</button><span id="detail-quantity">1</span><button type="button" data-detail-qty="plus" aria-label="Increase quantity">+</button></div></div>
        <button class="button button-primary full-button" type="button" data-detail-add="${escapeHtml(product.id)}">Add to bag <span aria-hidden="true">↗</span></button>
        <p class="detail-delivery"><b>Delivery information</b> · service area and live availability are not connected in this prototype.</p>
        <div class="detail-disclosure">Ingredient, allergen, nutrition, storage and cooking details must be supplied and verified by the business before this product page is used for real sales. Pack sizes and prices shown here are demo data.</div>
        ${related.length ? `<div class="related-products"><div class="tiny-label">MORE IN ${escapeHtml(product.category.toUpperCase())}</div><div class="related-links">${related.map((item) => `<a href="/products/${escapeHtml(item.slug)}" data-product-route="${escapeHtml(item.slug)}">${escapeHtml(item.name)} <span>↗</span></a>`).join('')}</div></div>` : ''}
      </div>
    </div>
  `, '.close-button');
  dialog.dataset.productId = product.id;
  dialog.querySelector('.detail-main-image img')?.style.setProperty('object-position', product.imagePosition);
}

function renderCart(pushRoute = false) {
  if (pushRoute) { navigate('/cart'); return; }
  const lines = getCartLines();
  if (!lines.length) {
    openOverlay('cart', `
      ${dialogHeader('YOUR BAG', 'A little room for good things.')}
      <div class="dialog-content"><div class="empty-state"><div class="empty-icon" aria-hidden="true">✳</div><h3>Your bag is taking a breather.</h3><p>Explore the demo range and add a favourite. This storefront does not place live orders.</p><a class="button button-primary" href="#shop" data-close-shop>Explore the range <span aria-hidden="true">↗</span></a></div></div>
    `);
    return;
  }
  const totals = getTotals();
  const lineHtml = lines.map((line) => `
    <article class="cart-line" data-product-id="${escapeHtml(line.product.id)}" data-variant-id="${escapeHtml(line.variant.id)}">
      <div class="cart-thumb"><img src="${escapeHtml(line.product.image)}" alt="Concept image for ${escapeHtml(line.product.name)}"></div>
      <div class="cart-line-main"><h3>${escapeHtml(line.product.name)}</h3><p>${escapeHtml(line.variant.label.replace(' · concept size', ''))} · ${formatINR(line.variant.price)} each</p>
        <div class="cart-line-tools"><div class="quantity-control" aria-label="Quantity for ${escapeHtml(line.product.name)}"><button type="button" data-cart-qty="minus" data-focus-key="qty-${escapeHtml(line.product.id)}-${escapeHtml(line.variant.id)}-minus" aria-label="Decrease ${escapeHtml(line.product.name)} quantity">−</button><span>${line.quantity}</span><button type="button" data-cart-qty="plus" data-focus-key="qty-${escapeHtml(line.product.id)}-${escapeHtml(line.variant.id)}-plus" aria-label="Increase ${escapeHtml(line.product.name)} quantity">+</button></div><button type="button" class="remove-item" data-remove-line>Remove</button></div>
      </div><strong class="cart-line-price">${formatINR(line.lineTotal)}</strong>
    </article>`).join('');
  const deliveryCopy = totals.delivery === 0
    ? `Demo delivery estimate: free above ${formatINR(totals.freeDeliveryThreshold)}.`
    : `Demo delivery estimate: ${formatINR(totals.delivery)} under ${formatINR(totals.freeDeliveryThreshold)}.`;
  openOverlay('cart', `
    ${dialogHeader(`YOUR BAG · ${getCartCount()} ${getCartCount() === 1 ? 'ITEM' : 'ITEMS'}`, 'The good stuff, together.')}
    <div class="dialog-content"><div class="cart-lines">${lineHtml}</div>
      <button type="button" class="remove-item" data-clear-cart style="margin-top:1rem">Clear bag</button>
      <div class="cart-summary">
        <div class="summary-row"><span>Demo subtotal</span><strong>${formatINR(totals.subtotal)}</strong></div>
        <div class="summary-row"><span>Demo delivery estimate</span><strong>${totals.delivery ? formatINR(totals.delivery) : '₹0'}</strong></div>
        <div class="summary-row total"><span>Demo total</span><strong>${formatINR(totals.total)}</strong></div>
        <p class="summary-note">${deliveryCopy} Illustrative rule only. Final charges, tax, stock and delivery are not connected or verified. No live payment will be collected.</p>
        <button type="button" class="button button-primary full-button" data-go-checkout>Continue to demo checkout <span aria-hidden="true">↗</span></button>
      </div>
    </div>
  `);
}

function checkoutSummaryMarkup(lines = getCartLines()) {
  const totals = getTotals();
  const items = lines.map((line) => `<div class="checkout-item"><span>${escapeHtml(line.product.name)} · ${escapeHtml(line.variant.label.replace(' · concept size', ''))} × ${line.quantity}</span><strong>${formatINR(line.lineTotal)}</strong></div>`).join('');
  return `<h3>Your order summary</h3>${items}<div class="summary-row" style="margin-top:1rem"><span>Demo subtotal</span><strong>${formatINR(totals.subtotal)}</strong></div><div class="summary-row"><span>Demo delivery</span><strong>${totals.delivery ? formatINR(totals.delivery) : '₹0'}</strong></div><div class="summary-row total"><span>Demo total</span><strong>${formatINR(totals.total)}</strong></div>
    <label class="field-label" style="margin-top:1rem">Coupon / discount code
      <input type="text" disabled placeholder="Codes aren't enabled in this demo" aria-describedby="coupon-note">
    </label><span id="coupon-note" class="form-disclaimer">No discount is applied. Promotions are not configured.</span>
    <div class="demo-payment"><b>DEMO CHECKOUT · NO PAYMENT</b>This form stores a sample order in this browser only. It does not contact SMAT Chicken, take payment or arrange delivery. Razorpay is not configured.</div>`;
}

function openCheckout(pushRoute = false) {
  if (pushRoute) { navigate('/checkout'); return; }
  const lines = getCartLines();
  if (!lines.length) {
    showToast('Your bag is empty. Add a product before checkout.');
    renderCart(true);
    return;
  }
  const address = getDemoAddress() || {};
  openOverlay('checkout', `
    ${dialogHeader('DEMO CHECKOUT', 'One last step · no payment taken')}
    <div class="checkout-layout">
      <div class="checkout-form-wrap">
        <h3 class="checkout-title">Delivery details</h3>
        <p class="form-disclaimer" style="margin:0 0 1rem">Use fictional details only. A demo order stores its address in this browser until cleared from Guest account; nothing is sent to the business.</p>
        <form class="checkout-form" id="checkout-form" novalidate>
          <div class="checkout-grid">
            <label class="field-label">Full name <input name="name" autocomplete="name" required minlength="2" value="${escapeHtml(address.name || '')}" placeholder="Your name"></label>
            <label class="field-label">Mobile number <input name="mobile" type="tel" inputmode="numeric" autocomplete="tel-national" required pattern="[0-9]{10}" maxlength="10" value="${escapeHtml(address.mobile || '')}" placeholder="10-digit mobile number" aria-describedby="mobile-hint"><span id="mobile-hint" class="form-disclaimer">Use 10 digits for this demo form.</span></label>
            <label class="field-label wide">Email address <input name="email" type="email" autocomplete="email" required value="${escapeHtml(address.email || '')}" placeholder="you@example.com"></label>
            <label class="field-label wide">House / building <input name="house" autocomplete="address-line1" required value="${escapeHtml(address.house || '')}" placeholder="House or building"></label>
            <label class="field-label wide">Street <input name="street" autocomplete="address-line2" required value="${escapeHtml(address.street || '')}" placeholder="Street name"></label>
            <label class="field-label">Area <input name="area" required value="${escapeHtml(address.area || '')}" placeholder="Area / locality"></label>
            <label class="field-label">City <input name="city" autocomplete="address-level2" required value="${escapeHtml(address.city || '')}" placeholder="City"></label>
            <label class="field-label">District <input name="district" required value="${escapeHtml(address.district || '')}" placeholder="District"></label>
            <label class="field-label">State / UT <input name="state" autocomplete="address-level1" required value="${escapeHtml(address.state || '')}" placeholder="State"></label>
            <label class="field-label">PIN code <input name="pin" inputmode="numeric" autocomplete="postal-code" required pattern="[0-9]{6}" maxlength="6" value="${escapeHtml(address.pin || '')}" placeholder="6 digits"></label>
            <label class="field-label wide">Delivery instructions <textarea name="instructions" placeholder="Optional note for the demo order">${escapeHtml(address.instructions || '')}</textarea></label>
            <label class="field-label wide">Payment method
              <select name="payment" aria-label="Demo payment method"><option value="demo">Demo order · no payment collected</option><option value="razorpay" disabled>Razorpay · not configured</option></select>
            </label>
          </div>
          <p class="error-message" id="checkout-error" role="alert"></p>
          <div class="checkout-actions"><button class="button button-primary full-button" type="submit">Place demo order · no charge <span aria-hidden="true">↗</span></button><p class="form-disclaimer">A demo confirmation will be generated locally. This is not a real order or delivery request.</p></div>
        </form>
      </div>
      <aside class="checkout-summary">${checkoutSummaryMarkup(lines)}</aside>
    </div>
  `, '#checkout-form input[name="name"]');
}

function orderTracking(order) {
  return `<div class="tracking-timeline" aria-label="Demo order status timeline">${ORDER_STAGES.map((stage, index) => {
    const active = index === 0 && order.status === 'Order Confirmed';
    return `<div class="tracking-step ${active ? 'active' : ''}"><b>${escapeHtml(stage)}</b><span>${active ? 'Stored demo status' : 'Not yet updated'}</span></div>`;
  }).join('')}</div>`;
}

function renderOrder(order) {
  if (!order) {
    openOverlay('order', `${dialogHeader('ORDER LOOKUP', 'No stored order found')}<div class="dialog-content"><div class="empty-state"><div class="empty-icon">?</div><h3>We could not find that order.</h3><p>Order history exists only in the browser where a demo checkout was created.</p><a class="button button-primary" href="#shop" data-close-shop>Return to the catalogue</a></div></div>`);
    return;
  }
  const orderItems = (order.items || []).map((item) => `<div class="checkout-item"><span>${escapeHtml(item.name)} · ${escapeHtml(item.variant)} × ${item.quantity}</span><strong>${formatINR(item.lineTotal)}</strong></div>`).join('');
  const address = order.address || {};
  openOverlay('order', `
    ${dialogHeader('ORDER TRACKING · DEMO', 'Your demo order is on record')}
    <div class="confirmation">
      <div class="confirmation-mark" aria-hidden="true">✓</div>
      <h2>ORDER NOTED.</h2>
      <p>This is a local confirmation for a demo only. It was not sent to the business, paid for, or dispatched.</p>
      <div class="order-reference">${escapeHtml(order.id)}</div>
      <div class="account-banner"><strong>Demo status: ${escapeHtml(order.status || 'Order Confirmed')}</strong><br>Status information below comes from this browser's stored demo record, not a live fulfilment system.</div>
      ${orderTracking(order)}
      <div class="order-detail-columns"><div><div class="tiny-label">DEMO DELIVERY ADDRESS</div><p>${escapeHtml([address.name, address.house, address.street, address.area, address.city, address.district, address.state, address.pin].filter(Boolean).join(', '))}</p></div><div><div class="tiny-label">ORDER TOTAL</div><p class="order-total-large">${formatINR(order.total || 0)}</p></div></div>
      <div class="confirmation-actions"><a class="button button-primary" href="#shop" data-close-shop>Continue shopping <span aria-hidden="true">↗</span></a><button class="text-link light-link" type="button" data-open-account>View order history</button></div>
    </div>
  `);
}

function renderAccount(pushRoute = false) {
  if (pushRoute) { navigate('/account'); return; }
  const orders = getOrders();
  const wishlist = getWishlist().map(productById).filter(Boolean);
  const address = getDemoAddress();
  const latestName = orders[0]?.customer?.name || 'Guest shopper';
  const addressText = address
    ? [address.house, address.street, address.area, address.city, address.district, address.state, address.pin].filter(Boolean).map(escapeHtml).join(', ')
    : 'No demo address saved yet.';
  const orderCards = orders.length ? orders.map((order) => `
    <div class="order-card"><b>${escapeHtml(order.id)}</b><span>${new Date(order.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })} · ${formatINR(order.total || 0)} · demo record</span>
      <button type="button" data-order-view="${escapeHtml(order.id)}">View order</button></div>`).join('') : '<p class="account-empty">No order history stored on this device yet.</p>';
  const wishRows = wishlist.length ? wishlist.map((product) => `
    <div class="order-card"><b>${escapeHtml(product.name)}</b><span>${escapeHtml(product.category)} · from ${formatINR(currentPrice(product))} (demo)</span><button type="button" data-product-route="${escapeHtml(product.slug)}">View product</button></div>`).join('') : '<p class="account-empty">Saved favourites will appear here on this device.</p>';
  openOverlay('account', `
    ${dialogHeader('GUEST ACCOUNT · DEMO', 'A little corner for your favourites')}
    <div class="account-content">
      <div class="account-banner"><strong>Guest mode · ${escapeHtml(latestName)}</strong><br>No sign-in or secure account service is connected. Order history, saved favourites and address are stored in this browser only.</div>
      <div class="tiny-label">PROFILE</div><p class="account-profile-line">${escapeHtml(latestName)} <span>· secure profile not configured</span></p>
      <h3 class="account-section-title">Order history</h3>${orderCards}
      <h3 class="account-section-title">Saved address</h3><p class="account-address">${addressText}</p>
      <h3 class="account-section-title">Wishlist</h3>${wishRows}
      <div class="account-controls"><button class="text-link light-link" type="button" data-clear-demo>Clear this browser's demo data</button><span>There is no live account to sign out of.</span></div>
    </div>
  `);
}

function renderAdmin() {
  const orders = getOrders();
  const revenue = orders.reduce((sum, order) => sum + Number(order.total || 0), 0);
  const pending = orders.filter((order) => order.status !== 'Delivered' && order.status !== 'Cancelled').length;
  const best = products.slice(0, 5);
  const orderRows = orders.length ? orders.slice(0, 8).map((order) => `<tr><td>${escapeHtml(order.id)}</td><td>${escapeHtml(order.customer?.name || 'Demo customer')}</td><td><strong>${formatINR(order.total || 0)}</strong></td><td class="admin-status">${escapeHtml(order.status)} · demo</td></tr>`).join('') : '<tr><td colspan="4">No locally stored demo orders.</td></tr>';
  const productRows = best.map((product) => `<tr><td>${escapeHtml(product.name)}</td><td>${escapeHtml(product.category)}</td><td>${formatINR(currentPrice(product))} <span class="admin-status">demo</span></td><td>Not connected</td></tr>`).join('');
  openOverlay('admin', `
    ${dialogHeader('OPERATIONS · PREVIEW ONLY', 'Store dashboard')}
    <div class="admin-content">
      <div class="admin-banner"><strong>Read-only prototype.</strong> This route has no authentication, database, inventory service or server-side authorization. Do not use for real operations; connect protected server APIs before launch.</div>
      <div class="admin-metrics">
        <div class="admin-metric"><span>Demo revenue</span><strong>${formatINR(revenue)}</strong></div>
        <div class="admin-metric"><span>Demo orders</span><strong>${orders.length}</strong></div>
        <div class="admin-metric"><span>Pending demo</span><strong>${pending}</strong></div>
        <div class="admin-metric"><span>Catalogue items</span><strong>${products.length}</strong></div>
      </div>
      <h3 class="account-section-title">Recent demo orders</h3><div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Order</th><th>Customer</th><th>Total</th><th>Status</th></tr></thead><tbody>${orderRows}</tbody></table></div>
      <h3 class="account-section-title">Product catalogue · read-only</h3><div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Product</th><th>Collection</th><th>Price</th><th>Inventory</th></tr></thead><tbody>${productRows}</tbody></table></div>
      <p class="form-disclaimer">Inventory movements, low-stock alerts, uploads, analytics, permissions and status updates require a protected backend and verified business data.</p>
    </div>
  `);
}

function renderRoute() {
  const path = cleanPath(location.pathname);
  if (path === '/') {
    document.title = 'SMAT Chicken — From Freezer to Fire';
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
      openOverlay('not-found', `${dialogHeader('PRODUCT', 'Not found')}<div class="dialog-content"><p>This product is not part of the demo catalogue.</p><a class="button button-primary" href="#shop" data-close-shop>Explore the range</a></div>`);
    }
    return;
  }
  if (path === '/cart') { document.title = 'Your bag | SMAT Chicken'; renderCart(false); return; }
  if (path === '/checkout') { document.title = 'Demo checkout | SMAT Chicken'; openCheckout(false); return; }
  if (path === '/account') { document.title = 'Guest account | SMAT Chicken'; renderAccount(false); return; }
  if (path === '/admin') { document.title = 'Admin preview | SMAT Chicken'; renderAdmin(); return; }
  if (path.startsWith('/orders/')) { document.title = 'Order tracking | SMAT Chicken'; renderOrder(getOrder(path.slice('/orders/'.length))); return; }
  document.title = 'SMAT Chicken — From Freezer to Fire';
  closeOverlayOnly();
}

function createOrder(form) {
  const formData = new FormData(form);
  const customer = {
    name: String(formData.get('name') || '').trim(),
    mobile: String(formData.get('mobile') || '').trim(),
    email: String(formData.get('email') || '').trim()
  };
  const address = {
    name: customer.name,
    mobile: customer.mobile,
    email: customer.email,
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
  const totals = getTotals();
  if (!lines.length) return null;
  let id;
  do {
    id = `SMT-${new Date().getFullYear().toString().slice(-2)}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  } while (getOrder(id));
  const order = {
    id,
    createdAt: new Date().toISOString(),
    status: 'Order Confirmed',
    demo: true,
    customer,
    address,
    items: lines.map((line) => ({
      productId: line.product.id,
      name: line.product.name,
      variant: line.variant.label.replace(' · concept size', ''),
      quantity: line.quantity,
      unitPrice: line.variant.price,
      lineTotal: line.lineTotal
    })),
    subtotal: totals.subtotal,
    delivery: totals.delivery,
    total: totals.total,
    paymentStatus: 'No payment · demo only'
  };
  saveDemoAddress(address);
  saveDemoOrder(order);
  clearCart();
  navigate(`/orders/${order.id}`);
  announce(`Demo order ${order.id} saved in this browser. No payment was taken.`);
  return order;
}

function onCheckoutSubmit(form) {
  const error = document.getElementById('checkout-error');
  error.textContent = '';
  const mobile = form.elements.namedItem('mobile');
  const pin = form.elements.namedItem('pin');
  if (mobile && !/^\d{10}$/.test(mobile.value.trim())) {
    mobile.setCustomValidity('Enter a 10-digit mobile number for this demo form.');
  } else if (mobile) mobile.setCustomValidity('');
  if (pin && !/^\d{6}$/.test(pin.value.trim())) {
    pin.setCustomValidity('Enter a 6-digit PIN code.');
  } else if (pin) pin.setCustomValidity('');
  if (!form.reportValidity()) return;
  const order = createOrder(form);
  if (!order) error.textContent = 'Your bag is empty. Add a product before placing a demo order.';
}

function resetDemoData() {
  try {
    localStorage.removeItem('smat-demo-orders-v1');
    localStorage.removeItem('smat-demo-cart-v1');
    localStorage.removeItem('smat-demo-wishlist-v1');
    localStorage.removeItem('smat-demo-address-v1');
  } catch { /* The browser may have storage disabled. */ }
  clearCart();
  showToast('This browser’s SMAT demo data has been cleared.');
  renderAccount(false);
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

  document.querySelectorAll('.collection-chip').forEach((chip) => chip.addEventListener('click', () => updateFilter(chip.dataset.filter)));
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

    const openProductButton = event.target.closest('[data-open-product]');
    if (openProductButton) {
      openProduct(productById(openProductButton.dataset.openProduct), true);
      return;
    }
    const quickAddButton = event.target.closest('[data-quick-add]');
    if (quickAddButton) {
      const result = addToCart(quickAddButton.dataset.quickAdd, quickAddButton.dataset.variant, 1);
      if (result.ok) showToast(`${result.product.name} · ${result.variant.label.replace(' · concept size', '')} added to your bag.`, true);
      return;
    }
    const wishlistButton = event.target.closest('[data-wishlist]');
    if (wishlistButton) {
      const result = toggleWishlist(wishlistButton.dataset.wishlist);
      renderCatalogue();
      showToast(result.saved ? 'Saved to your demo wishlist.' : 'Removed from your demo wishlist.');
      return;
    }
    const featureOrder = event.target.closest('.order-alfaham');
    if (featureOrder) {
      const product = productById(featureOrder.dataset.product || 'full-alfaham');
      if (product) openProduct(product, true);
      return;
    }
    const clear = event.target.closest('[data-clear-cart]');
    if (clear) { clearCart(); showToast('Your demo bag has been cleared.'); return; }
    const clearDemo = event.target.closest('[data-clear-demo]');
    if (clearDemo) { resetDemoData(); return; }
    const orderButton = event.target.closest('[data-order-view]');
    if (orderButton) { navigate(`/orders/${encodeURIComponent(orderButton.dataset.orderView)}`); return; }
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
    const cropButton = event.target.closest('[data-gallery-crop]');
    if (cropButton) {
      dialog.querySelectorAll('.detail-thumb').forEach((thumb) => {
        const active = thumb === cropButton;
        thumb.classList.toggle('active', active);
        thumb.setAttribute('aria-pressed', String(active));
      });
      const mainImage = document.getElementById('detail-main-img');
      if (mainImage) mainImage.style.objectPosition = cropButton.dataset.galleryCrop;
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
      if (price && variant) price.innerHTML = `${formatINR(variant.price)} <small>illustrative demo price</small>`;
    }
  });

  dialog.addEventListener('submit', (event) => {
    if (event.target.id === 'checkout-form') {
      event.preventDefault();
      onCheckoutSubmit(event.target);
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
  renderRoute();
}

init();
