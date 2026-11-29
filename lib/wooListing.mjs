const wooIdPattern = /^wp-dosalga-(mexico|usa)-([1-9]\d*)$/;

export function hasSalePrice(product) {
  const price = Number(product?.salePrice);
  return Number.isFinite(price) && price > 0;
}

export function isSaleBlocked(product) {
  return product?.wooFrozen === true || product?.status === 'paused';
}

export function wooListingIdentity(product) {
  const match = wooIdPattern.exec(String(product?.id || ''));
  if (!match) return null;
  const market = match[1] === 'mexico' ? 'MX' : 'US';
  return { productId: match[2], market, currency: market === 'MX' ? 'MXN' : 'USD',
    host: `wp-dosalga-${market.toLowerCase()}.o7digitalgroup.com` };
}

// Older MX-to-US drafts predate catalogIntake.needsWooListing. A source MX
// product ID must never be mistaken for a linked product in the US shop.
export function needsWooListing(product) {
  if (wooListingIdentity(product)) return false;
  return Boolean(product?.catalogIntake?.needsWooListing
    || product?.marketImport?.status === 'pending_us_review'
    || String(product?.id || '').startsWith('railway-us-import-'));
}

export function wooPublicationBlocker(product) {
  if (product?.archived || product?.status === 'archived') return 'Producto archivado: restaura la ficha antes de publicar un precio.';
  if (isSaleBlocked(product)) return 'Venta bloqueada en WooCommerce. Reactiva la ficha en esta tienda antes de publicar un precio.';
  const identity = wooListingIdentity(product);
  if (!identity) {
    const market = product?.siteId === 'dosalga-usa' ? 'US' : 'MX';
    return `No hay una ficha WooCommerce ${market} vinculada. Guarda el borrador, agrega el producto a esta tienda desde CJ y sincroniza el catálogo para publicar su precio.`;
  }
  return null;
}
