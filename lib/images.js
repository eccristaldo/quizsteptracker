// Tipos de imagen que acepta el editor visual (sin SVG: puede llevar scripts)
export const MAX_IMG = 1800000; // D1 acepta hasta ~2 MB por fila; el editor achica las fotos antes de subirlas
export const IMG_TYPES = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif' };

// Revisa que el archivo de verdad sea una imagen de ese tipo (no un HTML disfrazado)
export function looksLike(type, b) {
  const s = (i, txt) => [...txt].every((c, k) => b[i + k] === c.charCodeAt(0));
  if (type === 'image/png') return b[0] === 0x89 && s(1, 'PNG');
  if (type === 'image/jpeg') return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  if (type === 'image/gif') return s(0, 'GIF8');
  if (type === 'image/webp') return s(0, 'RIFF') && s(8, 'WEBP');
  return false;
}
