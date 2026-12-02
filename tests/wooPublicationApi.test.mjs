import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import babel from 'next/dist/compiled/babel/core.js';

const url = new URL('../pages/api/woocommerce/publish-price.js', import.meta.url);
const { code } = babel.transformSync(fs.readFileSync(url, 'utf8'), {
  filename: url.pathname, presets: ['next/babel'], babelrc: false, configFile: false,
});
const require = createRequire(import.meta.url);
const draft = { id: 'railway-us-import-source', siteId: 'dosalga-usa', sku: 'CJYD2878205', saleCurrency: 'USD',
  marketImport: { status: 'pending_us_review', sourceWooProductId: 123 },
  cjPriceProposal: { price: 30, currency: 'USD', savedAt: 'saved' } };

async function publish(product, method = 'POST', variants = [{ id: 456 }]) {
  const calls = [];
  const dependencies = {
    '@/lib/adminAuth': { withAuth: handler => handler },
    '@/lib/productRepository': {
      databaseIsAvailable: () => true, listProducts: async () => [product],
      beginWooPricePublication: async () => { calls.push('begin'); return 'operation'; },
      stageRailwayPricePublication: async () => { calls.push('stage'); },
      finishWooPricePublication: async () => { calls.push('finish'); return { pendingSourceChanges: false }; },
    },
    '@/services/woocommerce': {
      hasWooWriteCredentials: () => true,
      reviewWooPrice: async () => { calls.push('review'); return { targets: variants }; },
      publishWooPrice: async (identity, price, sku, settings) => {
        calls.push(`publish:${identity.market}:${identity.productId}`);
        return { currencyVerified: true, updated: settings.variantPrices || [{ id: 456, price: 30 }] };
      },
    },
  };
  const module = { exports: {} };
  new Function('require', 'module', 'exports', code)(specifier => dependencies[specifier]
    || require(specifier.replace('@/', '../')), module, module.exports);
  const response = { status(value) { this.statusCode = value; return this; }, json(value) { this.body = value; return this; } };
  await module.exports.default({ method, query: { productId: product.id },
    body: { productId: product.id, savedAt: 'saved', confirmAllVariants: true } }, response);
  return { response, calls };
}

test('unlinked US publication returns a useful conflict before any WooCommerce call or price staging', async () => {
  for (const method of ['GET', 'POST']) {
    const { response, calls } = await publish(draft, method);
    assert.equal(response.statusCode, 409);
    assert.match(response.body.message, /No hay una ficha WooCommerce US vinculada/);
    assert.deepEqual(calls, []);
  }
  assert.equal(draft.cjPriceProposal.price, 30);
});

test('after linkage the same saved draft publishes only to the target US product and is verified', async () => {
  const { response, calls } = await publish({ ...draft, id: 'wp-dosalga-usa-456' });
  assert.equal(response.statusCode, 200);
  assert.equal(response.body.publication.state, 'woo_verified');
  assert.equal(response.body.publication.price, 30);
  assert.deepEqual(calls, ['review', 'begin', 'stage', 'publish:US:456', 'finish']);
});

test('frozen and archived listings cannot stage prices or write to WooCommerce', async () => {
  for (const state of [{ wooFrozen: true }, { archived: true }]) {
    const { response, calls } = await publish({ ...draft, id: 'wp-dosalga-usa-456', ...state });
    assert.equal(response.statusCode, 409);
    assert.deepEqual(calls, []);
  }
});

test('the API records separate variant confirmations and rejects a missing variant before staging Railway', async () => {
  const variantPrices = [{ id: 456, sku: 'M', price: 30 }, { id: 457, sku: 'XL', price: 45 }];
  const product = { ...draft, id: 'wp-dosalga-usa-450', cjPriceProposal: { ...draft.cjPriceProposal, variantPrices } };
  const success = await publish(product, 'POST', variantPrices);
  assert.equal(success.response.statusCode, 200);
  assert.deepEqual(success.response.body.publication.variantPrices, variantPrices);
  const changed = await publish(product, 'POST', [...variantPrices, { id: 458, sku: 'XXL' }]);
  assert.equal(changed.response.statusCode, 502);
  assert.deepEqual(changed.calls, ['review']);
});
