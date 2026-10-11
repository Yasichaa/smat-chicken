import { productById, variantFor } from './catalog.js';

const CART_KEY = 'smat-demo-cart-v1';
const ORDERS_KEY = 'smat-demo-orders-v1';
const WISHLIST_KEY = 'smat-demo-wishlist-v1';
const ADDRESS_KEY = 'smat-demo-address-v1';
const DEMO_DELIVERY_FEE = 49;
const FREE_DELIVERY_THRESHOLD = 999;

function readJSON(key, fallback) {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) : fallback;
  } catch {
    return fallback;
  }
}

function writeJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // The storefront remains usable for the current tab if browser storage is unavailable.
  }
}

function normalizeCart(items) {
  if (!Array.isArray(items)) return [];
  return items.filter((line) => {
    const product = productById(line?.productId);
    return product && variantFor(product, line?.variantId) && Number.isFinite(Number(line.quantity));
  }).map((line) => ({
    productId: line.productId,
    variantId: line.variantId,
    quantity: Math.max(1, Math.min(99, Math.floor(Number(line.quantity))))
  }));
}

let cart = normalizeCart(readJSON(CART_KEY, []));
const subscribers = new Set();

function notify() {
  writeJSON(CART_KEY, cart);
  for (const subscriber of subscribers) subscriber(getCartLines());
}

export function subscribeCart(callback) {
  subscribers.add(callback);
  callback(getCartLines());
  return () => subscribers.delete(callback);
}

export function getCartLines() {
  return cart.map((line) => {
    const product = productById(line.productId);
    const variant = variantFor(product, line.variantId);
    return {
      ...line,
      product,
      variant,
      lineTotal: variant.price * line.quantity
    };
  }).filter((line) => line.product && line.variant);
}

export function getCartCount() {
  return cart.reduce((sum, line) => sum + line.quantity, 0);
}

export function getSubtotal() {
  return getCartLines().reduce((sum, line) => sum + line.lineTotal, 0);
}

export function getDeliveryFee(subtotal = getSubtotal()) {
  if (subtotal <= 0 || subtotal >= FREE_DELIVERY_THRESHOLD) return 0;
  return DEMO_DELIVERY_FEE;
}

export function getTotals() {
  const subtotal = getSubtotal();
  const delivery = getDeliveryFee(subtotal);
  return { subtotal, delivery, total: subtotal + delivery, freeDeliveryThreshold: FREE_DELIVERY_THRESHOLD };
}

export function addToCart(productId, variantId, quantity = 1) {
  const product = productById(productId);
  const variant = variantFor(product, variantId);
  if (!product || !variant) return { ok: false, reason: 'That product is not available in this demo catalogue.' };

  const safeQuantity = Math.max(1, Math.min(99, Math.floor(Number(quantity) || 1)));
  const existing = cart.find((line) => line.productId === productId && line.variantId === variant.id);
  if (existing) existing.quantity = Math.min(99, existing.quantity + safeQuantity);
  else cart.push({ productId, variantId: variant.id, quantity: safeQuantity });
  notify();
  return { ok: true, product, variant, quantity: safeQuantity };
}

export function setCartQuantity(productId, variantId, quantity) {
  const line = cart.find((item) => item.productId === productId && item.variantId === variantId);
  if (!line) return false;
  const next = Math.floor(Number(quantity));
  if (!Number.isFinite(next) || next <= 0) cart = cart.filter((item) => item !== line);
  else line.quantity = Math.min(99, next);
  notify();
  return true;
}

export function removeCartLine(productId, variantId) {
  const next = cart.filter((line) => !(line.productId === productId && line.variantId === variantId));
  if (next.length === cart.length) return false;
  cart = next;
  notify();
  return true;
}

export function clearCart() {
  cart = [];
  notify();
}

export function getOrders() {
  const orders = readJSON(ORDERS_KEY, []);
  return Array.isArray(orders) ? orders : [];
}

export function getOrder(orderId) {
  return getOrders().find((order) => order.id === orderId) || null;
}

export function saveDemoOrder(order) {
  const orders = getOrders();
  orders.unshift(order);
  writeJSON(ORDERS_KEY, orders.slice(0, 40));
  return order;
}

export function toggleWishlist(productId) {
  const product = productById(productId);
  if (!product) return { saved: false, items: getWishlist() };
  const items = new Set(getWishlist());
  const saved = !items.has(productId);
  if (saved) items.add(productId);
  else items.delete(productId);
  writeJSON(WISHLIST_KEY, [...items]);
  return { saved, items: [...items] };
}

export function getWishlist() {
  const items = readJSON(WISHLIST_KEY, []);
  return Array.isArray(items) ? items.filter((id) => typeof id === 'string') : [];
}

export function saveDemoAddress(address) {
  writeJSON(ADDRESS_KEY, address);
}

export function getDemoAddress() {
  return readJSON(ADDRESS_KEY, null);
}

export function getDemoDeliveryRules() {
  return { fee: DEMO_DELIVERY_FEE, threshold: FREE_DELIVERY_THRESHOLD };
}
