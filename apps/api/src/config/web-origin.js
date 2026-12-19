export function normalizeWebOrigin(origin) {
  return origin?.replace(/\/+$/, '');
}
