import test from 'node:test';
import assert from 'node:assert/strict';
import { validateCjPriceProposal } from '../lib/cjPricing.mjs';
import { wooPriceTargets, variantEditorRows } from '../lib/variantPricing.mjs';
import { calculateProductMargin } from '../lib/margins.js';

const targets = [{ id: 11, sku: 'SHIRT-M', price: 300 }, { id: 12, sku: 'SHIRT-XL', price: 400 }];
const variantPrices = targets.map(item => ({ ...item, price: item.price + 50 }));
const proposal = { price: 999, currency: 'MXN', shippingIncluded: true, minDeliveryDays: 5, maxDeliveryDays: 12, variantPrices };

test('a variant proposal stores distinct prices and uses the minimum as the parent display price', () => {
  const saved = validateCjPriceProposal(proposal);
  assert.equal(saved.price, 350);
  assert.deepEqual(saved.variantPrices.map(item => item.price), [350, 450]);
  assert.deepEqual(wooPriceTargets(targets, saved.price, saved.variantPrices).map(item => item.nextPrice), [350, 450]);
  for (const variantPrices of [[], [targets[0], targets[0]], [{ ...targets[0], price: 0 }], [{ ...targets[0], id: -1 }]]) {
    assert.throws(() => validateCjPriceProposal({ ...proposal, variantPrices }));
  }
});

test('variant identity or SKU drift and incomplete plans fail before remote price writes', () => {
  for (const plan of [[variantPrices[0]], [...variantPrices, { id: 13, sku: 'OTHER', price: 10 }],
    variantPrices.map(item => item.id === 12 ? { ...item, sku: 'OTHER' } : item), [variantPrices[0], variantPrices[0]]]) {
    assert.throws(() => wooPriceTargets(targets, 350, plan));
  }
});

test('all freight rows remain visible and match WooCommerce only by an unambiguous exact SKU', () => {
  const variants = [{ vid: 'm', sku: 'SHIRT-M', name: 'M' }, { vid: 'xl', sku: 'SHIRT-XL', name: 'XL' }, { vid: 'xxl', sku: 'SHIRT-XXL', name: 'XXL' }];
  assert.equal(variantEditorRows({ variantFreight: { variants } }).length, 3);
  const rows = variantEditorRows({ variantFreight: { variants } }, targets);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].quote.vid, 'm');
  assert.equal(rows[2].target, undefined);
  assert.equal(variantEditorRows({ variantFreight: { variants: [variants[0], { ...variants[0], vid: 'duplicate' }] } }, targets)[0].quote, null);
});

test('published variant margins compare each price against its own freight instead of the cheapest price against the most expensive size', () => {
  const product = { salePrice: 20, saleCurrency: 'USD', shippingIncluded: true, variantFreight: { method: 'CJ', variants: [
    { sku: 'M', cjCostUsd: 5, routes: [{ method: 'CJ', shippingCost: 3 }] },
    { sku: 'XL', cjCostUsd: 15, routes: [{ method: 'CJ', shippingCost: 10 }] },
  ] }, wooPricePublication: { state: 'woo_verified', price: 20, currency: 'USD', variantPrices: [{ sku: 'M', price: 20 }, { sku: 'XL', price: 50 }] } };
  const margin = calculateProductMargin(product);
  assert.equal(margin.marginRate, 0.5);
  assert.equal(margin.profit, 25);
});
