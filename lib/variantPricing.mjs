// Match prices to WooCommerce identities, never to a size label or SKU prefix.
export function wooPriceTargets(targets, price, variantPrices) {
  if (!variantPrices?.length) return targets.map(target => ({ ...target, nextPrice: price }));
  const byId = new Map(variantPrices.map(item => [String(item.id), item]));
  if (byId.size !== variantPrices.length || targets.length !== byId.size) {
    throw new Error('Las variantes cambiaron. Vuelve a cargar todas las variantes antes de publicar.');
  }
  return targets.map(target => {
    const item = byId.get(String(target.id));
    if (!item || String(item.sku || '') !== String(target.sku || '')
      || !Number.isFinite(item.price) || item.price < 0.01 || item.price > 99999999.99) {
      throw new Error('Revisa el SKU y el precio de cada variante antes de publicar.');
    }
    return { ...target, nextPrice: item.price };
  });
}

export function variantEditorRows(product, targets = []) {
  const freight = product.variantFreight;
  const quotes = freight?.variants || [];
  const used = new Set();
  const rows = targets.map(target => {
    const matches = target.sku && targets.filter(item => item.sku === target.sku).length === 1
      ? quotes.filter(item => item.sku === target.sku) : [];
    const quote = matches.length === 1 ? matches[0] : null;
    if (quote) used.add(quote);
    return { key: `woo-${target.id}`, target, quote, name: target.title || quote?.name || target.sku || `Variante ${target.id}` };
  });
  return [...rows, ...quotes.filter(quote => !used.has(quote)).map((quote, index) => ({
    key: `cj-${quote.vid || index}`, quote, name: quote.name || quote.sku || 'Variante CJ',
  }))];
}
