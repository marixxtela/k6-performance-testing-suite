import { SharedArray } from 'k6/data';

const PRODUCTS = new SharedArray('products', () => {
  const out = [];
  const cats = ['electronics', 'apparel', 'books', 'home', 'sports', 'beauty'];
  for (let i = 0; i < 500; i++) {
    out.push({
      id: `prod-${i.toString().padStart(4, '0')}`,
      sku: `SKU-${i}`,
      price: Math.round((5 + Math.random() * 495) * 100) / 100,
      category: cats[i % cats.length],
      popularity: Math.random(),
    });
  }
  return out;
});

const CARDS = new SharedArray('cards', () => [
  { number: '4111111111111111', cvc: '123', exp: '12/30', brand: 'visa' },
  { number: '5555555555554444', cvc: '321', exp: '11/29', brand: 'mastercard' },
  { number: '378282246310005', cvc: '1234', exp: '10/28', brand: 'amex' },
]);

export function randomUser() {
  return {
    id: `u-${Math.floor(Math.random() * 1e6)}`,
    email: `perf-${Math.random().toString(36).slice(2, 10)}@example.com`,
    locale: pick(['pt-BR', 'en-US', 'es-ES']),
  };
}

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function popularProduct() {
  let best = PRODUCTS[0];
  for (let i = 0; i < 5; i++) {
    const cand = PRODUCTS[Math.floor(Math.random() * PRODUCTS.length)];
    if (cand.popularity > best.popularity) best = cand;
  }
  return best;
}

export function randomProduct() {
  return PRODUCTS[Math.floor(Math.random() * PRODUCTS.length)];
}

export function randomCard() {
  return CARDS[Math.floor(Math.random() * CARDS.length)];
}

export function randomCart() {
  const size = 1 + Math.floor(Math.random() * 4);
  const items = [];
  for (let i = 0; i < size; i++) {
    const p = randomProduct();
    items.push({ productId: p.id, quantity: 1 + Math.floor(Math.random() * 3), price: p.price });
  }
  return { items, total: items.reduce((s, it) => s + it.price * it.quantity, 0) };
}
