import test from 'node:test';
import assert from 'node:assert/strict';
import { catalogueFacets, matchesCatalogueFilters, compareRecentValidation } from '../lib/catalogueFilters.mjs';
import { matchesCatalogueTab } from '../lib/catalogueView.mjs';

const shirt = { id: 'wp-dosalga-mexico-1', name: 'Camisa algodón', brand: 'Dosalga', subtitle: 'Ropa de verano',
  wooType: 'variable', sku: 'CAMISA', salePrice: 350, saleCurrency: 'MXN',
  variantFreight: { variants: [{ name: 'Azul / XL', sku: 'CAM-XL' }, { name: 'Blanco / M', sku: 'CAM-M' }] } };

test('catalogue search combines words across product, subtitle and variant SKU and ignores accents', () => {
  assert.equal(matchesCatalogueFilters(shirt, { query: 'algodon verano CAM-XL' }), true);
  assert.equal(matchesCatalogueFilters(shirt, { query: 'verano rojo' }), false);
  assert.equal(matchesCatalogueFilters(shirt, { type: 'variable', brand: 'Dosalga', subtitle: 'Ropa de verano', variation: 'Azul / XL' }), true);
  for (const filter of [{ type: 'simple' }, { brand: 'Otra' }, { subtitle: 'Invierno' }, { variation: 'Rojo / XL' }]) {
    assert.equal(matchesCatalogueFilters(shirt, filter), false);
  }
  assert.deepEqual(catalogueFacets([shirt]).variations, ['Azul / XL', 'Blanco / M']);
  assert.equal(matchesCatalogueFilters({ ...shirt, subtitle: '', catalogSources: { 'woocommerce-mx': { data: { subtitle: 'Ropa de verano' } } } }, { subtitle: 'Ropa de verano' }), true);
});

test('recent validations remain findable after a draft change or source change, ordered by last confirmation', () => {
  const older = { ...shirt, cjPriceProposal: { savedAt: 'old' }, wooPricePublication: { state: 'woo_verified', at: '2026-12-01T12:00:00Z' } };
  const newer = { ...older, id: 'wp-dosalga-mexico-2', pendingSourceChanges: true,
    cjPriceProposal: { savedAt: 'new-draft', price: 450 },
    wooPricePublication: { ...older.wooPricePublication, at: '2026-12-02T12:00:00Z' } };
  assert.equal(matchesCatalogueTab(newer, 'recent'), true);
  assert.equal(matchesCatalogueTab(newer, 'active'), false);
  assert.deepEqual([older, newer].sort(compareRecentValidation), [newer, older]);
  for (const changes of [{ archived: true }, { wooFrozen: true }, { salePrice: 0 }]) {
    assert.equal(matchesCatalogueTab({ ...newer, ...changes }, 'recent'), false);
  }
  assert.equal(matchesCatalogueTab({ ...newer, wooPricePublication: { state: 'failed' } }, 'recent'), false);
});
