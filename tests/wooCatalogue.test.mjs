import test from 'node:test';
import assert from 'node:assert/strict';
import { groupWooCatalogue, isWooVariation } from '../lib/wooCatalogue.mjs';

const parent = { id: 'wp-dosalga-mexico-38788', siteId: 'dosalga-mexico', sku: 'CJYD1555485', name: 'Pants',
  productUrl: 'https://shop.test/product/pants/', salePrice: 295 };
const child = { ...parent, id: 'wp-dosalga-mexico-38790', sku: 'CJYD155548505EV',
  productUrl: `${parent.productUrl}?attribute_style=KC190+style&attribute_size=2XL`,
  cjPriceProposal: { price: 395, currency: 'MXN', savedAt: '2026-11-28T00:00:00Z' } };

test('historical variation rows group under the exact parent and retain independent saved drafts', () => {
  const products = [child, parent, { ...child, id: 'wp-dosalga-mexico-38792', cjPriceProposal: null }];
  const before = structuredClone(products);
  const grouped = groupWooCatalogue(products);
  assert.equal(grouped.length, 1);
  assert.equal(grouped[0].id, parent.id);
  assert.equal(grouped[0].salePrice, 295, 'a child draft must never replace the parent price');
  assert.equal(grouped[0].wooVariationCount, 2);
  assert.deepEqual(grouped[0].wooVariationDrafts, [{ id: child.id, sku: child.sku, proposal: child.cjPriceProposal }]);
  assert.deepEqual(products, before, 'grouping must not mutate saved records');
});

test('explicit parent and variation IDs group rows without relying on product names', () => {
  const grouped = groupWooCatalogue([{ ...parent, productUrl: '', wooVariationIds: [38792, 38794] },
    { ...child, productUrl: '', wooParentId: 38788, name: 'Different title' },
    { ...child, id: 'wp-dosalga-mexico-38792', productUrl: '' }]);
  assert.equal(grouped.length, 1);
  assert.equal(grouped[0].wooVariationCount, 2);
  assert.equal(grouped[0].wooVariationDrafts.length, 2);
});

test('same titles, other markets, missing parents and independently archived rows remain visible', () => {
  const unrelated = { ...parent, id: 'wp-dosalga-mexico-500', productUrl: 'https://shop.test/product/other-pants/' };
  const otherMarket = { ...child, id: 'wp-dosalga-usa-38790', siteId: 'dosalga-usa' };
  const archived = { ...child, archived: true };
  assert.equal(groupWooCatalogue([parent, unrelated, otherMarket, archived]).length, 4);
  assert.deepEqual(groupWooCatalogue([child]), [child]);
});

test('plain WordPress permalinks retain product IDs when identifying parents', () => {
  const one = { ...parent, productUrl: 'https://shop.test/?post_type=product&p=38788' };
  const two = { ...parent, id: 'wp-dosalga-mexico-999', productUrl: 'https://shop.test/?post_type=product&p=999' };
  const variation = { ...child, productUrl: `${one.productUrl}&attribute_size=XL` };
  const result = groupWooCatalogue([one, two, variation]);
  assert.equal(result.length, 2);
  assert.equal(result[0].wooVariationCount, 1);
  assert.equal(result[1].wooVariationCount, undefined);
});

test('variation detection handles REST metadata and legacy attribute URLs without classifying parents as children', () => {
  for (const product of [{ type: 'variation' }, { parent_id: 38788 }, child,
    { permalink: 'https://shop.test/product/pants/?variation_id=38790' }]) assert.equal(isWooVariation(product), true);
  for (const product of [parent, { type: 'variable', parent_id: 0, variations: [38790] }, { productUrl: 'invalid' }]) assert.equal(isWooVariation(product), false);
});
