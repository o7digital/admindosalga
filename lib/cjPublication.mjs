import { wooListingIdentity } from './wooListing.mjs';

export function listingIdentity(product) {
  const identity = wooListingIdentity(product);
  if (!identity) throw new Error('No hay una ficha WooCommerce vinculada para este mercado. Agrega el producto desde CJ y sincroniza el catálogo.');
  if (product.archived || product.status === 'archived') throw new Error('Producto archivado: restaura la ficha antes de modificar WooCommerce.');
  return identity;
}

export function selectShop(shops, identity) {
  const matches = shops.filter(shop => {
    let host;
    try { host = new URL(String(shop.name).includes('://') ? shop.name : `https://${shop.name}`).hostname; } catch { return false; }
    return host === identity.host && String(shop.type).toLowerCase() === 'woocommerce' && Number(shop.status) === 1 && shop.currencyCode === identity.currency;
  });
  if (matches.length !== 1) throw new Error('An authorized CJ shop with the exact WooCommerce hostname and currency is required.');
  return matches[0];
}

export function publicationVariants(detail, identity, proposal) {
  if (!detail || String(detail.platformProductId) !== identity.productId) throw new Error('This WooCommerce product was not found in the selected CJ shop. Synchronize the shop in CJ first.');
  if (proposal.currency !== identity.currency) throw new Error(`Dashboard currency ${proposal.currency} does not match the ${identity.market} shop currency ${identity.currency}. No prices were sent.`);
  if (!Array.isArray(detail.variants) || detail.variants.length === 0) throw new Error('CJ returned no store variants. Price publishing requires verified variant IDs.');
  const seen = new Set();
  return detail.variants.map(v => {
    if (String(v.platformProductId) !== identity.productId || !v.platformVariantId || seen.has(String(v.platformVariantId))
      || !v.platformVariantSku || !v.platformVariantTitle || !v.platformVariantImage) {
      throw new Error('CJ variant identity or currency is incomplete. No prices were sent.');
    }
    seen.add(String(v.platformVariantId));
    return { id: String(v.platformVariantId), productId: identity.productId, title: v.platformVariantTitle,
      sku: v.platformVariantSku, image: v.platformVariantImage, shopPrice: proposal.price, shopPriceCurrency: proposal.currency };
  });
}

export function allVariantsAccepted(variants, results) {
  return variants.every(v => results.some(r => String(r.id) === v.id && String(r.productId) === v.productId && r.saveSuccess === true));
}

export function sourceRevisionMap(sources = {}) {
  return Object.fromEntries(Object.entries(sources || {}).map(([source, snapshot]) => [source, snapshot.revision]));
}

export function sourceRevisionsMatch(reviewed, sources) {
  return JSON.stringify(Object.entries(reviewed || {}).sort()) === JSON.stringify(Object.entries(sourceRevisionMap(sources)).sort());
}
