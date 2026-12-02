import { freightShippingTotal, variantFreightSummary } from './variantFreight.mjs';
import { calculateProductMargin } from './margins.js';

export const CJ_TARGET_MARGIN = 0.35;

export function suggestCjPrice(product, shippingIncluded) {
  const variants = variantFreightSummary({ ...product, shippingIncluded });
  if (variants && !variants.complete) return null;
  if (variants?.worst) product = { ...product, cjCostUsd: variants.worst.cjCostUsd, shippingUsd: freightShippingTotal(variants.worst.route) };
  const cost = Number(product.cjCostUsd ?? product.cjCost);
  const shipping = Number(product.shippingUsd ?? product.shippingCost);
  if (!Number.isFinite(cost) || cost <= 0) return null;
  // Imported zero freight is not a confirmed free shipping quote.
  if (shippingIncluded && (!Number.isFinite(shipping) || shipping < 0
    || (shipping === 0 && !variants?.complete && product.shippingConfirmed !== true))) return null;
  const fees = Number(product.platformFeeRate || 0);
  const taxes = Number(product.taxRate || 0);
  const denominator = 1 - CJ_TARGET_MARGIN - fees - taxes;
  if (!Number.isFinite(denominator) || denominator <= 0 || fees < 0 || taxes < 0) return null;
  const { landedCost } = calculateProductMargin({ ...product, variantFreight: null, wooPricePublication: null, shippingIncluded });
  return Math.ceil((landedCost / denominator) * 100 - 1e-8) / 100;
}

export function validateCjPriceProposal(input) {
  const price = input?.price;
  const min = input?.minDeliveryDays;
  const max = input?.maxDeliveryDays;
  if (typeof price !== 'number' || !Number.isFinite(price) || price < 0.01 || price > 99999999.99) {
    throw new Error('Ingresa un precio entre 0.01 y 99,999,999.99.');
  }
  if (typeof input.shippingIncluded !== 'boolean') throw new Error('Indica si el envío está incluido.');
  if (!Number.isInteger(min) || !Number.isInteger(max) || min < 1 || max < min || max > 365) {
    throw new Error('Los plazos deben ser días enteros entre 1 y 365, con el máximo mayor o igual al mínimo.');
  }
  if (!['USD', 'MXN'].includes(input.currency)) throw new Error('La moneda debe ser USD o MXN.');
  let variantPrices;
  if (input.variantPrices !== undefined) {
    if (!Array.isArray(input.variantPrices) || !input.variantPrices.length || input.variantPrices.length > 2000) {
      throw new Error('Carga todas las variantes y revisa sus precios.');
    }
    const ids = new Set();
    variantPrices = input.variantPrices.map(item => {
      if (!Number.isSafeInteger(item?.id) || item.id <= 0 || ids.has(item.id)
        || typeof item.sku !== 'string' || item.sku.length > 500
        || typeof item.price !== 'number' || !Number.isFinite(item.price) || item.price < 0.01 || item.price > 99999999.99) {
        throw new Error('Cada variante debe tener un identificador único y un precio entre 0.01 y 99,999,999.99.');
      }
      ids.add(item.id);
      return { id: item.id, sku: item.sku, title: String(item.title || '').slice(0, 500), price: Math.round((item.price + Number.EPSILON) * 100) / 100 };
    });
  }
  return {
    price: variantPrices ? Math.min(...variantPrices.map(item => item.price)) : Math.round((price + Number.EPSILON) * 100) / 100,
    ...(variantPrices ? { variantPrices } : {}),
    currency: input.currency,
    shippingIncluded: input.shippingIncluded,
    minDeliveryDays: min,
    maxDeliveryDays: max,
    status: 'draft',
    savedAt: new Date().toISOString(),
  };
}
