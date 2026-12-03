export const products = [];

export function replaceProducts(rows) {
  const catalog = Array.isArray(rows) ? rows.map((row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    category: row.category,
    featured: false,
    image: row.image_url || '',
    imagePosition: '50% 50%',
    description: row.description || '',
    ingredients: row.ingredients || '',
    allergenInfo: row.allergen_info || '',
    nutritionInfo: row.nutrition_info || '',
    storageInstructions: row.storage_instructions || '',
    cookingInstructions: row.cooking_instructions || '',
    variants: (row.variants || []).map((variant) => ({
      id: variant.id,
      sku: variant.sku,
      label: variant.label,
      packGrams: variant.pack_grams,
      priceMinor: variant.price_minor,
      price: variant.price_minor / 100
    }))
  })) : [];
  products.splice(0, products.length, ...catalog);
}

export function categories() {
  return [...new Set(products.map((product) => product.category))].sort((a, b) => a.localeCompare(b));
}

export function productById(id) {
  return products.find((product) => product.id === id) || null;
}

export function productBySlug(slug) {
  return products.find((product) => product.slug === slug) || null;
}

export function variantFor(product, variantId) {
  return product?.variants.find((variant) => variant.id === variantId) || product?.variants[0] || null;
}

export function formatINR(amount) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency', currency: 'INR', maximumFractionDigits: 2
  }).format(Number(amount) || 0);
}
