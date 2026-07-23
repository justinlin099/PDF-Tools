export function isAdFreePolicyPath(pathname) {
  const cleanPath=pathname.split(/[?#]/,1)[0];
  return /(?:^|\/)(?:privacy|terms)\/?$/.test(cleanPath);
}
