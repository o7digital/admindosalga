const normalize = value => String(value || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
const plainText = value => String(value || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
export const productSubtitle = product => plainText(product.subtitle || product.subTitle || product.subcategory || product.shortDescription || product.short_description
  || Object.values(product.catalogSources || {}).find(source => source.data?.subtitle)?.data.subtitle || '');
export const productType = product => product.wooType || product.type ||
  ((product.wooVariationCount || product.wooVariationIds?.length || product.variantFreight?.variants?.length) > 1 ? 'variable' : 'simple');
export const productVariants = product => [
  ...(product.variantFreight?.variants || []), ...(product.variations || []), ...(product.wooVariations || []),
  ...(product.cjPriceProposal?.variantPrices || []), ...(product.wooPricePublication?.variantPrices || []),
];
const variantName = item => item.name || item.title || '';

export function catalogueFacets(products) {
  const unique = values => [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es-MX'));
  return {
    types: unique(products.map(productType)), brands: unique(products.map(item => item.brand)),
    subtitles: unique(products.map(productSubtitle)), variations: unique(products.flatMap(item => productVariants(item).map(variantName))),
  };
}

export function matchesCatalogueFilters(product, { query = '', type = '', brand = '', subtitle = '', variation = '' } = {}) {
  const variants = productVariants(product);
  if (type && productType(product) !== type || brand && product.brand !== brand
    || subtitle && productSubtitle(product) !== subtitle || variation && !variants.some(item => variantName(item) === variation)) return false;
  const text = normalize([product.name, product.brand, product.category, productSubtitle(product), productType(product),
    product.sku, product.cjSku, product.pid, ...variants.flatMap(item => [variantName(item), item.sku,
      ...(item.attributes || []).map(attribute => attribute.option || attribute.value || '')])].join(' '));
  return normalize(query).split(/\s+/).every(word => text.includes(word));
}

export function isRecentlyValidated(product) {
  return product.wooPricePublication?.state === 'woo_verified' && Number.isFinite(Date.parse(product.wooPricePublication.at));
}
export const compareRecentValidation = (a, b) => (Date.parse(b.wooPricePublication?.at) || 0) - (Date.parse(a.wooPricePublication?.at) || 0)
  || String(a.id).localeCompare(String(b.id));
