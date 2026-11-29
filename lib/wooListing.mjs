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
  if (product?.archived || product?.status === 'archived') return 'Produit archivé : restaurez la fiche avant de publier un prix.';
  if (isSaleBlocked(product)) return 'Vente bloquée dans WooCommerce. Réactivez la fiche dans cette boutique avant de publier un prix.';
  const identity = wooListingIdentity(product);
  if (!identity) {
    const market = product?.siteId === 'dosalga-usa' ? 'US' : 'MX';
    return `Aucune fiche WooCommerce ${market} liée. Enregistrez votre brouillon, listez le produit dans cette boutique depuis CJ, puis synchronisez le catalogue pour publier son prix.`;
  }
  return null;
}
