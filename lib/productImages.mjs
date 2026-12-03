export function originalProductImage(value) {
  if (typeof value !== 'string') return '';
  try {
    const url = new URL(value.trim());
    if (!['http:', 'https:'].includes(url.protocol)) return '';
    // WooCommerce imports used to retain only the cropped WordPress thumbnail.
    if (url.pathname.includes('/wp-content/uploads/')) {
      url.pathname = url.pathname.replace(/-\d+x\d+(?=\.[^.]+$)/, '');
    }
    return url.href;
  } catch { return ''; }
}

export function productImageSources(product) {
  const images = [product.imageUrl, ...Object.values(product.catalogSources || {}).map(source => source?.data?.image)];
  const sources = images.flatMap(value => {
    const original = originalProductImage(value);
    return original ? [original, value.trim()] : [];
  });
  const query = product.pid || product.cjSku || product.sku;
  if (product.id && query) {
    sources.push(`/api/cj/image?productId=${encodeURIComponent(product.id)}&query=${encodeURIComponent(query)}`);
  }
  return [...new Set(sources)];
}
