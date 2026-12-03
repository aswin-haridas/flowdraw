export function sessionRoute(path, base) {
  if (path === base || path === base + 'index.html') {
    return { id: crypto.randomUUID(), fresh: true };
  }
  if (!path.startsWith(base)) return null;
  const id = path.slice(base.length).replace(/\/$/, '');
  return /^[a-zA-Z0-9_-]{1,64}$/.test(id) ? { id, fresh: false } : null;
}
