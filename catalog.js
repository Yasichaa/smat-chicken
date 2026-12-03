export const products = [
  {
    id: 'tandoori-classic', slug: 'tandoori-classic', name: 'Tandoori Classic', category: 'Classic', featured: true,
    image: '/smat-kebab.jpg', imagePosition: '66% 53%',
    description: 'A familiar, warmly spiced favourite for easy weeknight dinners.',
    variants: [{ id: '500g', label: '500 g · concept size', price: 369 }, { id: '1kg', label: '1 kg · concept size', price: 699 }]
  },
  {
    id: 'smoky-bbq', slug: 'smoky-bbq', name: 'Smoky BBQ', category: 'Smoky', featured: true,
    image: '/smat-alfaham.jpg', imagePosition: '68% 52%',
    description: 'A bold, smoky-style marinade made for grill nights and sharing.',
    variants: [{ id: '500g', label: '500 g · concept size', price: 389 }, { id: '1kg', label: '1 kg · concept size', price: 729 }]
  },
  {
    id: 'peri-peri', slug: 'peri-peri-chicken', name: 'Peri Peri Heat', category: 'Fiery', featured: true,
    image: '/smat-kebab.jpg', imagePosition: '74% 57%',
    description: 'A lively chilli-inspired flavour for those who like a little heat.',
    variants: [{ id: '500g', label: '500 g · concept size', price: 379 }, { id: '1kg', label: '1 kg · concept size', price: 719 }]
  },
  {
    id: 'malai-cream', slug: 'malai-cream-chicken', name: 'Malai Cream', category: 'Creamy', featured: false,
    image: '/smat-alfaham.jpg', imagePosition: '57% 46%',
    description: 'A mellow, creamy-style marinade for a softer flavour profile.',
    variants: [{ id: '500g', label: '500 g · concept size', price: 399 }, { id: '1kg', label: '1 kg · concept size', price: 749 }]
  },
  {
    id: 'lemon-herb', slug: 'lemon-herb-chicken', name: 'Lemon & Herb', category: 'Bright', featured: false,
    image: '/smat-frozen.jpg', imagePosition: '54% 50%',
    description: 'A bright, herb-led direction for a fresh take on chicken.',
    variants: [{ id: '500g', label: '500 g · concept size', price: 379 }, { id: '1kg', label: '1 kg · concept size', price: 719 }]
  },
  {
    id: 'pepper-roast', slug: 'pepper-roast-chicken', name: 'Pepper Roast', category: 'Peppery', featured: false,
    image: '/smat-frozen.jpg', imagePosition: '69% 42%',
    description: 'A pepper-forward classic with a little extra warmth.',
    variants: [{ id: '500g', label: '500 g · concept size', price: 379 }, { id: '1kg', label: '1 kg · concept size', price: 719 }]
  }
];

export const categories = ['All', 'Classic', 'Smoky', 'Fiery', 'Creamy', 'Bright', 'Peppery'];

export function productById(id) {
  return products.find((product) => product.id === id) || null;
}

export function productBySlug(slug) {
  return products.find((product) => product.slug === slug) || null;
}

export function variantFor(product, variantId) {
  return product?.variants.find((variant) => variant.id === variantId) || product?.variants[0] || null;
}

export function categoryImage(category) {
  if (category === 'Smoky' || category === 'Creamy') return '/smat-alfaham.jpg';
  if (category === 'Classic' || category === 'Fiery') return '/smat-kebab.jpg';
  return '/smat-frozen.jpg';
}

export function formatINR(amount) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency', currency: 'INR', maximumFractionDigits: 0
  }).format(Number(amount) || 0);
}
