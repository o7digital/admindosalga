// Keep the order of the remaining working rows. The caller controls queue
// membership so a successful validation can leave pending immediately.
export function retainCatalogueRows(products, matching, retainedIds = [], canRetain = () => true) {
  const available = new Map(products.filter(product => !product.archived && product.status !== 'archived' && canRetain(product))
    .map(product => [product.id, product]));
  const retained = new Set(retainedIds);
  return [...retainedIds.flatMap(id => available.has(id) ? [available.get(id)] : []),
    ...matching.filter(product => !retained.has(product.id))];
}

export function createCatalogueReadGuard() {
  let revision = 0;
  return {
    changed: () => { revision++; },
    async read(load, apply) {
      const startedAt = revision;
      const products = await load();
      // A read started before a local save must not undo the save on arrival.
      if (revision === startedAt) apply(products);
    },
  };
}

export function applyWooPricePublication(product, publication) {
  return {
    ...product,
    previousSalePrice: publication.previousPrice,
    salePrice: publication.price,
    pendingSourceChanges: publication.pendingSourceChanges ?? product.pendingSourceChanges,
    status: 'approved',
    catalogIntake: product.catalogIntake ? { ...product.catalogIntake, state: 'approved' } : undefined,
    priceRegistry: product.priceRegistry ? { ...product.priceRegistry,
      finalPrice: publication.price, finalCurrency: publication.currency,
      exchangeRate: publication.exchangeRate ?? product.exchangeRate,
      decisionSource: 'admin-woo-publication', verified: true,
    } : product.priceRegistry,
    wooPricePublication: publication,
    shippingIncluded: publication.shippingIncluded ?? product.shippingIncluded,
    minDeliveryDays: publication.minDeliveryDays ?? product.minDeliveryDays,
    maxDeliveryDays: publication.maxDeliveryDays ?? product.maxDeliveryDays,
  };
}
