import { calculateProductMargin, formatCurrency } from './margins.js';
import { freightShippingTotal, variantFreightSummary } from './variantFreight.mjs';
import { hasSalePrice, isSaleBlocked, needsWooListing, wooListingIdentity } from './wooListing.mjs';

export function catalogueMetrics(products) {
  const catalogue = products.filter(product => !product.archived && product.status !== 'archived');
  const priced = catalogue.filter(product => !needsWooListing(product) && !isSaleBlocked(product) && hasSalePrice(product));
  return {
    total: catalogue.length,
    wooListings: catalogue.filter(product => wooListingIdentity(product)).length,
    drafts: catalogue.filter(needsWooListing).length,
    priced: priced.length,
    included: priced.filter(product => product.shippingIncluded === true).length,
    averageMargin: priced.length ? priced.reduce((sum, product) => sum + calculateProductMargin(product).marginRate, 0) / priced.length : 0,
  };
}

export function productAudit(product, now = Date.now()) {
  const margin = calculateProductMargin(product);
  const saleUsd = product.saleCurrency === 'USD' ? Number(product.salePrice) : Number(product.salePrice) / margin.exchangeRate;
  const costUsd = margin.cjCostUsd;
  const pendingListing = needsWooListing(product);
  const freight = variantFreightSummary(product);
  const shippingUsd = freight
    ? freight.confirmed ? Math.max(...freight.rows.filter(row => row.confirmed).map(row => freightShippingTotal(row.route))) : null
    : Number(product.shippingUsd ?? product.shippingCost);
  const issues = [];
  const add = (code, severity, message, action) => issues.push({ code, severity, message, action });
  if (product.pendingSourceChanges) add('source-changes', 85, 'Cambios de CJ / WooCommerce por revisar', 'Abrir los datos de origen, verificar los costos y volver a publicar el precio después de revisarlos.');
  if (pendingListing) add('pending-listing', 40, 'Borrador · agregar a WooCommerce para este mercado', 'Guardar el borrador, agregar el producto a la tienda de este mercado desde CJ y sincronizar el catálogo.');
  else if (!(saleUsd > 0)) add('missing-price', 100, 'Precio de venta faltante o inválido', 'Verificar el precio y la moneda en WooCommerce.');
  if (!pendingListing && costUsd > 0 && saleUsd > 0 && saleUsd < costUsd) add('below-cj', 100,
    `Precio ${formatCurrency(saleUsd, 'USD')} inferior al costo CJ ${formatCurrency(costUsd, 'USD')}`,
    'Verificar la moneda de origen y la variante CJ antes de corregir el precio.');
  else if (!pendingListing && costUsd > 0 && saleUsd > 0 && margin.profit < 0) add('negative-margin', 95, 'Venta con pérdida después del envío y las comisiones', 'Recalcular el precio incluyendo el envío y las comisiones.');
  const landedCostUsd = costUsd + (product.shippingIncluded ? Number(shippingUsd) || 0 : 0);
  if (!pendingListing && costUsd > 0 && saleUsd / landedCostUsd >= 5) add('large-gap', 60, `Precio de venta ≥ 5 × el costo CJ${product.shippingIncluded ? ' + envío' : ''}: diferencia por revisar`, 'Revisar la moneda y la variante; esta diferencia no demuestra un error de precio.');
  if (!(costUsd > 0)) add('missing-cost', 80, 'Falta el costo CJ', 'Sincronizar el costo de la variante CJ.');
  if (freight ? !freight.complete : !(shippingUsd > 0 || shippingUsd === 0 && product.shippingConfirmed === true)) {
    add('missing-shipping', 75, freight?.confirmed ? 'Envío parcialmente confirmado por variante' : 'Falta el costo de envío / confirmar si es gratuito', 'Obtener una cotización CJ para el destino de este mercado.');
  }
  if (!pendingListing && costUsd > 0 && margin.profit >= 0 && margin.marginRate < 0.25) add('low-margin', 65, 'Margen estimado inferior al 25 %', 'Revisar el precio, el envío y las comisiones.');
  if (!pendingListing && Number(product.stock) <= 10) add('low-stock', 60, 'Inventario bajo o agotado', 'Verificar el inventario CJ antes de publicar.');
  if (!product.pid && !product.cjSku) add('unlinked', 70, 'Producto sin vincular a CJ', 'Confirmar el PID y el SKU de la variante.');
  if (!product.lastCjSyncAt || !Number.isFinite(Date.parse(product.lastCjSyncAt)) || now - Date.parse(product.lastCjSyncAt) > 7 * 86400000) add('stale-cj', 50, 'Datos CJ sin sincronizar desde hace más de 7 días o sin fecha', 'Actualizar los costos, el inventario y los plazos CJ.');
  if (Number(product.maxDeliveryDays) > 18) add('slow-shipping', 45, 'Plazo de entrega superior a 18 días', 'Revisar otra ruta logística.');
  if (!(Number(product.minDeliveryDays) > 0) || Number(product.maxDeliveryDays) < Number(product.minDeliveryDays)) add('invalid-eta', 70, 'Plazos de entrega faltantes o incoherentes', 'Confirmar los plazos mínimo y máximo para este destino.');
  if (product.cjChangeReport?.length) add('cj-changes', 55, 'Cambios CJ por revisar', 'Revisar los cambios de la última sincronización.');
  issues.sort((a, b) => b.severity - a.severity);
  return { saleUsd, costUsd, shippingUsd: Number.isFinite(shippingUsd) ? shippingUsd : null, issues, priority: issues[0]?.severity || 0, critical: issues.some(i => i.severity >= 90) };
}

export function auditCatalogue(products) {
  return products.filter(p => !p.archived && p.status !== 'archived').map(product => ({
    id: product.id, sku: product.sku, name: product.name, siteId: product.siteId,
    salePrice: product.salePrice, currency: product.saleCurrency,
    shippingIncluded: product.shippingIncluded, ...productAudit(product),
  })).filter(p => p.issues.length).sort((a, b) => b.priority - a.priority || a.saleUsd / (a.costUsd || 1) - b.saleUsd / (b.costUsd || 1) || String(a.id).localeCompare(String(b.id)));
}

export function compareProductPriority(a, b, left = productAudit(a), right = productAudit(b)) {
  return right.priority - left.priority || left.saleUsd / (left.costUsd || 1) - right.saleUsd / (right.costUsd || 1) || String(a.id).localeCompare(String(b.id));
}

export function isPublishedCurrent(product) {
  return Boolean(!needsWooListing(product) && !product.archived && product.status !== 'archived'
    && !isSaleBlocked(product) && hasSalePrice(product) && product.cjPriceProposal?.savedAt
    && product.wooPricePublication?.state === 'woo_verified'
    && product.wooPricePublication.proposalSavedAt === product.cjPriceProposal.savedAt
    && Number(product.wooPricePublication.price) === Number(product.salePrice)
    && product.wooPricePublication.currency === product.saleCurrency
    && !product.pendingSourceChanges);
}

export function productRowClass(product, audit = productAudit(product)) {
  if (isSaleBlocked(product)) return 'sale-blocked-row';
  if (!hasSalePrice(product) || needsWooListing(product)) return '';
  if (isPublishedCurrent(product)) return 'price-success-row';
  if (audit.critical) return 'price-alert-row';
  if (product.pendingSourceChanges) return 'source-review-row';
  if (audit.issues.some(issue => issue.code === 'large-gap')) return 'source-review-row';
  return '';
}

export function compareCataloguePriority(a, b, left = productAudit(a), right = productAudit(b)) {
  const aPublished = isPublishedCurrent(a), bPublished = isPublishedCurrent(b);
  return Number(isSaleBlocked(a)) - Number(isSaleBlocked(b))
    || Number(!hasSalePrice(a) || needsWooListing(a)) - Number(!hasSalePrice(b) || needsWooListing(b))
    || Number(aPublished) - Number(bPublished)
    || Number(right.critical) - Number(left.critical)
    || (aPublished && bPublished
      ? String(b.wooPricePublication.at || '').localeCompare(String(a.wooPricePublication.at || ''))
      : 0)
    || compareProductPriority(a, b, left, right);
}
