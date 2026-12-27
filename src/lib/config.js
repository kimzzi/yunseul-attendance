export function isProjectUrl(value) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' && parsed.pathname === '/'
      && !parsed.username && !parsed.password && !parsed.search && !parsed.hash;
  } catch {
    return false;
  }
}

export function canConnect(url, key) {
  return isProjectUrl(url) && /^sb_publishable_[a-zA-Z0-9_-]+$/.test(key || '');
}
