// ID de una lander a partir de su nombre (ej. "Gastos Finales" → "gastos-finales-x7k2")
export function slugify(name) {
  const base = String(name).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'lander';
  return `${base}-${Math.random().toString(36).slice(2, 6)}`;
}
