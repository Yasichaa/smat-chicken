export const products = [
  {
    id: 'whole-chicken', slug: 'whole-chicken', name: 'Whole Chicken', category: 'Frozen', featured: true,
    image: '/assets/smat-frozen.jpg', imagePosition: '54% 50%',
    description: 'A versatile centrepiece for slow weekends and generous tables.',
    variants: [{ id: '650g', label: '650 g · concept size', price: 359 }, { id: '900g', label: '900 g · concept size', price: 449 }, { id: '1-2kg', label: '1.2 kg · concept size', price: 599 }]
  },
  {
    id: 'chicken-breast', slug: 'chicken-breast', name: 'Chicken Breast', category: 'Frozen', featured: true,
    image: '/assets/smat-frozen.jpg', imagePosition: '69% 42%',
    description: 'An easy starting point for your own kitchen favourites.',
    variants: [{ id: '500g', label: '500 g · concept size', price: 329 }, { id: '1kg', label: '1 kg · concept size', price: 629 }]
  },
  {
    id: 'chicken-legs', slug: 'chicken-legs', name: 'Chicken Legs', category: 'Frozen', featured: false,
    image: '/assets/smat-frozen.jpg', imagePosition: '48% 60%',
    description: 'A classic cut, ready for the recipe you have in mind.',
    variants: [{ id: '500g', label: '500 g · concept size', price: 299 }, { id: '1kg', label: '1 kg · concept size', price: 569 }]
  },
  {
    id: 'chicken-wings', slug: 'chicken-wings', name: 'Chicken Wings', category: 'Frozen', featured: false,
    image: '/assets/smat-frozen.jpg', imagePosition: '76% 57%',
    description: 'A shareable cut for the grill, oven or a favourite sauce.',
    variants: [{ id: '500g', label: '500 g · concept size', price: 279 }, { id: '1kg', label: '1 kg · concept size', price: 529 }]
  },
  {
    id: 'chicken-drumsticks', slug: 'chicken-drumsticks', name: 'Chicken Drumsticks', category: 'Frozen', featured: false,
    image: '/assets/smat-frozen.jpg', imagePosition: '63% 63%',
    description: 'A familiar favourite with room for your own flavour.',
    variants: [{ id: '500g', label: '500 g · concept size', price: 289 }, { id: '1kg', label: '1 kg · concept size', price: 549 }]
  },
  {
    id: 'boneless-chicken', slug: 'boneless-chicken', name: 'Boneless Chicken', category: 'Frozen', featured: false,
    image: '/assets/smat-frozen.jpg', imagePosition: '61% 38%',
    description: 'A flexible kitchen staple for quick, considered meals.',
    variants: [{ id: '500g', label: '500 g · concept size', price: 349 }, { id: '1kg', label: '1 kg · concept size', price: 669 }]
  },
  {
    id: 'chicken-cuts', slug: 'chicken-cuts', name: 'Chicken Cuts', category: 'Frozen', featured: false,
    image: '/assets/smat-frozen.jpg', imagePosition: '51% 48%',
    description: 'A considered cut for everything from curries to the grill.',
    variants: [{ id: '500g', label: '500 g · concept size', price: 299 }, { id: '1kg', label: '1 kg · concept size', price: 569 }]
  },
  {
    id: 'seekh-kebab', slug: 'chicken-seekh-kebab', name: 'Chicken Seekh Kebab', category: 'Kebabs', featured: true,
    image: '/assets/smat-kebab.jpg', imagePosition: '50% 52%',
    description: 'A grill-side favourite, ready for your table.',
    variants: [{ id: '300g', label: '300 g · concept size', price: 259 }, { id: '600g', label: '600 g · concept size', price: 499 }]
  },
  {
    id: 'shish-kebab', slug: 'chicken-shish-kebab', name: 'Chicken Shish Kebab', category: 'Kebabs', featured: false,
    image: '/assets/smat-kebab.jpg', imagePosition: '40% 50%',
    description: 'A familiar skewer format for easy sharing.',
    variants: [{ id: '300g', label: '300 g · concept size', price: 279 }, { id: '600g', label: '600 g · concept size', price: 539 }]
  },
  {
    id: 'chicken-tikka', slug: 'chicken-tikka', name: 'Chicken Tikka', category: 'Kebabs', featured: true,
    image: '/assets/smat-kebab.jpg', imagePosition: '66% 53%',
    description: 'A ready-to-cook concept for a lively dinner table.',
    variants: [{ id: '300g', label: '300 g · concept size', price: 289 }, { id: '600g', label: '600 g · concept size', price: 559 }]
  },
  {
    id: 'malai-kebab', slug: 'chicken-malai-kebab', name: 'Chicken Malai Kebab', category: 'Kebabs', featured: false,
    image: '/assets/smat-kebab.jpg', imagePosition: '57% 46%',
    description: 'A softer, mellow direction for your kebab spread.',
    variants: [{ id: '300g', label: '300 g · concept size', price: 299 }, { id: '600g', label: '600 g · concept size', price: 579 }]
  },
  {
    id: 'spicy-kebab', slug: 'spicy-chicken-kebab', name: 'Spicy Chicken Kebab', category: 'Kebabs', featured: false,
    image: '/assets/smat-kebab.jpg', imagePosition: '74% 57%',
    description: 'A little extra drama for your grill-side plans.',
    variants: [{ id: '300g', label: '300 g · concept size', price: 269 }, { id: '600g', label: '600 g · concept size', price: 519 }]
  },
  {
    id: 'full-alfaham', slug: 'full-alfaham', name: 'Full Alfaham', category: 'Alfaham', featured: true,
    image: '/assets/smat-alfaham.jpg', imagePosition: '68% 52%',
    description: 'The full-table centrepiece in the SMAT campaign story.',
    variants: [{ id: 'whole', label: 'Whole · concept size', price: 749 }]
  },
  {
    id: 'half-alfaham', slug: 'half-alfaham', name: 'Half Alfaham', category: 'Alfaham', featured: true,
    image: '/assets/smat-alfaham.jpg', imagePosition: '70% 45%',
    description: 'A generous share of the signature Alfaham concept.',
    variants: [{ id: 'half', label: 'Half · concept size', price: 449 }]
  },
  {
    id: 'quarter-alfaham', slug: 'quarter-alfaham', name: 'Quarter Alfaham', category: 'Alfaham', featured: false,
    image: '/assets/smat-alfaham.jpg', imagePosition: '80% 56%',
    description: 'A smaller-format way into the charcoal chapter.',
    variants: [{ id: 'quarter', label: 'Quarter · concept size', price: 249 }]
  },
  {
    id: 'alfaham-combo', slug: 'alfaham-combo', name: 'Alfaham Combo', category: 'Alfaham', featured: false,
    image: '/assets/smat-alfaham.jpg', imagePosition: '60% 60%',
    description: 'A meal-set concept built around the signature reveal.',
    variants: [{ id: 'combo', label: 'Combo · concept size', price: 649 }]
  },
  {
    id: 'marinated-chicken', slug: 'ready-to-cook-marinated-chicken', name: 'Marinated Chicken', category: 'Ready to cook', featured: false,
    image: '/assets/smat-frozen.jpg', imagePosition: '72% 52%',
    description: 'A ready-to-cook range concept for a quicker start.',
    variants: [{ id: '500g', label: '500 g · concept size', price: 369 }, { id: '1kg', label: '1 kg · concept size', price: 699 }]
  }
];

export const categories = ['All', 'Frozen', 'Kebabs', 'Alfaham', 'Ready to cook'];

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
  if (category === 'Kebabs') return '/assets/smat-kebab.jpg';
  if (category === 'Alfaham') return '/assets/smat-alfaham.jpg';
  return '/assets/smat-frozen.jpg';
}

export function formatINR(amount) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency', currency: 'INR', maximumFractionDigits: 0
  }).format(Number(amount) || 0);
}
