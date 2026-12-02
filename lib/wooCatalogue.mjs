const wooId = product => /^wp-dosalga-(?:mexico|usa)-(\d+)$/.exec(String(product.id))?.[1];

const productLink = product => {
  try { return new URL(product.productUrl || product.permalink); } catch { return null; }
};

const parentLink = url => {
  const parent = new URL(url);
  for (const name of [...parent.searchParams.keys()]) {
    if (name === 'variation_id' || name.startsWith('attribute_')) parent.searchParams.delete(name);
  }
  parent.hash = '';
  parent.searchParams.sort();
  return parent.href;
};

export function isWooVariation(product) {
  const url = productLink(product);
  return (product.wooType || product.type) === 'variation'
    || Number(product.wooParentId || product.parent_id) > 0
    || Boolean(url && [...url.searchParams.keys()].some(key => key === 'variation_id' || key.startsWith('attribute_')));
}

// Historical imports included individual variations as catalogue products.
// Group only proven parent/child identities, never names or SKU prefixes. The
// stored rows and their price decisions remain untouched and individually usable.
export function groupWooCatalogue(products) {
  const byId = new Map();
  const byLink = new Map();
  const byVariation = new Map();
  const key = (product, value) => `${product.siteId}:${value}`;
  for (const product of products) {
    const id = wooId(product);
    if (!id || isWooVariation(product)) continue;
    byId.set(key(product, id), product);
    const url = productLink(product);
    if (url) byLink.set(key(product, parentLink(url)), product);
    for (const variation of product.wooVariationIds || []) byVariation.set(key(product, String(variation)), product);
  }
  const children = new Map();
  const grouped = new Set();
  for (const product of products) {
    const id = wooId(product);
    if (!id) continue;
    const url = productLink(product);
    const parent = byId.get(key(product, String(product.wooParentId || '')))
      || byVariation.get(key(product, id))
      || (isWooVariation(product) && url && byLink.get(key(product, parentLink(url))));
    if (!parent || parent === product || Boolean(parent.archived) !== Boolean(product.archived)) continue;
    if (!children.has(parent.id)) children.set(parent.id, []);
    children.get(parent.id).push(product);
    grouped.add(product.id);
  }
  return products.filter(product => !grouped.has(product.id)).map(product => {
    const variations = children.get(product.id);
    if (!variations) return product;
    return { ...product, wooVariationCount: Math.max(product.wooVariationIds?.length || 0, variations.length),
      wooVariations: variations.map(item => ({ id: Number(wooId(item)), sku: item.sku || '', title: item.name, price: item.salePrice })),
      wooVariationDrafts: variations.filter(item => item.cjPriceProposal).map(item => ({
        id: item.id, sku: item.sku, proposal: item.cjPriceProposal,
      })) };
  });
}
