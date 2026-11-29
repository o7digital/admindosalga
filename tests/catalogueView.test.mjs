import test from 'node:test';
import assert from 'node:assert/strict';
import { catalogueList, catalogueTabCounts, matchesCatalogueTab, canRetainCatalogueRow, needsProductReview } from '../lib/catalogueView.mjs';
import { compareCataloguePriority, isPublishedCurrent, productAudit, productRowClass } from '../lib/productAlerts.mjs';
import { applyWooPricePublication, retainCatalogueRows } from '../lib/catalogueEditing.mjs';

const priced = { id: 'wp-dosalga-mexico-1', saleCurrency: 'MXN', salePrice: 1550.18,
  cjCostUsd: 83.04, exchangeRate: 19.7203, shippingIncluded: true, shippingUsd: 0,
  stock: 20, status: 'review' };
const savedAt = '2026-11-28T22:35:18Z';
const validated = { ...priced, status: 'approved',
  cjPriceProposal: { price: priced.salePrice, currency: 'MXN', savedAt },
  wooPricePublication: { state: 'woo_verified', price: priced.salePrice, currency: 'MXN', proposalSavedAt: savedAt },
};
const blocked = { ...priced, id: 'wp-dosalga-mexico-2', salePrice: 0, wooFrozen: true };
const unpriced = { ...priced, id: 'wp-dosalga-mexico-3', salePrice: 0 };
const cjDraft = { ...unpriced, id: 'cj-dosalga-usa-4', catalogIntake: { needsWooListing: true } };

test('selling lists exclude blocked products and route every missing sale price to its own list', () => {
  const products = [blocked, unpriced, cjDraft, validated, priced];
  const list = tab => products.filter(product => matchesCatalogueTab(product, tab));
  assert.deepEqual(list('all'), [validated, priced]);
  assert.deepEqual(list('active'), [validated]);
  assert.deepEqual(list('review'), [priced]);
  assert.deepEqual(list('unpriced'), [unpriced, cjDraft]);
  assert.deepEqual(list('blocked'), [blocked]);
  assert.deepEqual(catalogueTabCounts(products), { all: 2, active: 1, review: 1, unpriced: 2, blocked: 1 });
});

test('a saved proposal is still unpriced until publication confirms the sale price', () => {
  const draft = { ...unpriced, cjPriceProposal: { price: 414.33, currency: 'MXN', savedAt } };
  assert.equal(matchesCatalogueTab(draft, 'all'), false);
  assert.equal(matchesCatalogueTab(draft, 'unpriced'), true);
  assert.equal(needsProductReview(draft), false);
  assert.equal(productRowClass(draft), '');
  for (const salePrice of [undefined, null, '', -1, NaN, Infinity]) {
    assert.equal(catalogueList({ ...priced, salePrice }), 'unpriced');
  }
});

test('a confirmed sale is green even when a cost warning remains, matching the luggage screenshot', () => {
  assert.equal(productAudit(validated).critical, true);
  assert.equal(isPublishedCurrent(validated), true);
  assert.equal(productRowClass(validated), 'price-success-row');
  assert.equal(needsProductReview(validated), false);
  assert.equal(productAudit(validated).issues[0].code, 'below-cj', 'the warning remains available inside the green row');
  const laterSourceChange = { ...validated, pendingSourceChanges: true };
  assert.equal(needsProductReview(laterSourceChange), true);
  assert.notEqual(productRowClass(laterSourceChange), 'price-success-row');
  assert.notEqual(productRowClass({ ...validated, salePrice: 1500 }), 'price-success-row');
});

test('blocking outranks historical confirmation and never produces an urgent pink or green row', () => {
  for (const state of [{ wooFrozen: true }, { status: 'paused' }]) {
    const product = { ...validated, ...state };
    assert.equal(catalogueList(product), 'blocked');
    assert.equal(matchesCatalogueTab(product, 'active'), false);
    assert.equal(productRowClass(product), 'sale-blocked-row');
    assert.equal(isPublishedCurrent(product), false);
    assert.equal(needsProductReview(product), false);
  }
  const archive = { ...blocked, archived: true };
  assert.equal(catalogueList(archive), null);
  assert.deepEqual(catalogueTabCounts([archive]), { all: 0, active: 0, review: 0, unpriced: 0, blocked: 0 });
});

test('unvalidated selling products precede confirmations, missing prices and blocked products', () => {
  const ordinary = { ...priced, id: 'ordinary', salePrice: 3000 };
  const products = [blocked, unpriced, cjDraft, validated, ordinary, priced].sort(compareCataloguePriority);
  assert.deepEqual(products.slice(0, 3).map(product => product.id), [priced.id, ordinary.id, validated.id]);
  assert.equal(products.at(-1).id, blocked.id);
});

test('a just-validated row leaves pending immediately even when the old working order was retained', () => {
  const products = [validated, blocked, unpriced, { ...priced, id: 'still-pending' }];
  const matching = products.filter(product => matchesCatalogueTab(product, 'review'));
  const retained = retainCatalogueRows(products, matching, [validated.id, blocked.id, unpriced.id, 'still-pending'],
    product => canRetainCatalogueRow(product, 'review'));
  assert.deepEqual(retained.map(product => product.id), ['still-pending']);
  const green = products.filter(product => matchesCatalogueTab(product, 'active'));
  assert.deepEqual(green.map(product => product.id), [validated.id]);
  assert.equal(productRowClass(green[0]), 'price-success-row');
  assert.deepEqual(catalogueTabCounts(products), { all: 2, active: 1, review: 1, unpriced: 1, blocked: 1 });
});

test('publication moves an unpriced product immediately into the green list without a manual reclassification', () => {
  const retained = retainCatalogueRows([validated, blocked], [], [validated.id, blocked.id],
    product => canRetainCatalogueRow(product, 'unpriced'));
  assert.deepEqual(retained, []);
  assert.equal(matchesCatalogueTab(validated, 'unpriced'), false);
  assert.equal(matchesCatalogueTab(validated, 'active'), true);
  assert.equal(productRowClass(validated), 'price-success-row');
});

test('the publication callback moves one pending product into the green list and updates both counters immediately', () => {
  const before = { ...priced, pendingSourceChanges: true,
    cjPriceProposal: validated.cjPriceProposal, catalogIntake: { state: 'pending_review' } };
  const next = applyWooPricePublication(before, { ...validated.wooPricePublication, pendingSourceChanges: false });
  assert.equal(before.status, 'review');
  assert.equal(next.status, 'approved');
  assert.equal(next.catalogIntake.state, 'approved');
  assert.equal(productRowClass(next), 'price-success-row');
  assert.deepEqual(catalogueTabCounts([before]), { all: 1, active: 0, review: 1, unpriced: 0, blocked: 0 });
  assert.deepEqual(catalogueTabCounts([next]), { all: 1, active: 1, review: 0, unpriced: 0, blocked: 0 });
  const pendingRows = retainCatalogueRows([next], [], [before.id], product => canRetainCatalogueRow(product, 'review'));
  assert.deepEqual(pendingRows, []);
  const newerSource = applyWooPricePublication(before, { ...validated.wooPricePublication, pendingSourceChanges: true });
  assert.equal(matchesCatalogueTab(newerSource, 'review'), true, 'a source change arriving during publication is not silently validated');
  assert.equal(matchesCatalogueTab(newerSource, 'active'), false);
});
