import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import babel from 'next/dist/compiled/babel/core.js';
import { AdminSessionContext } from '../lib/adminSessionContext.js';

const loadComponent = file => {
  const url = new URL(`../components/${file}.js`, import.meta.url);
  const { code } = babel.transformSync(fs.readFileSync(url, 'utf8'), {
    filename: url.pathname, presets: ['next/babel'], babelrc: false, configFile: false,
  });
  const module = { exports: {} };
  const require = createRequire(url);
  const resolve = specifier => require(specifier.startsWith('@/')
    ? fileURLToPath(new URL(`../${specifier.slice(2)}`, import.meta.url)) : specifier);
  new Function('require', 'module', 'exports', code)(resolve, module, module.exports);
  return module.exports;
};
const { CjCostCell, RailwayPriceCell, SalePriceCell } = loadComponent('ProductPriceCells');
const VariantFreight = loadComponent('VariantFreight').default;
const CjPriceCell = loadComponent('CjPriceCell').default;
const render = (component, props) => renderToStaticMarkup(React.createElement(component, props));

test('the grouped price editor explains all-variation publication and keeps old child drafts separate', () => {
  const product = { id: 'parent', name: 'Pants', saleCurrency: 'MXN', salePrice: 295, wooVariationCount: 42,
    wooVariationDrafts: [{ id: 'child', sku: 'PANTS-XL', proposal: { price: 395, currency: 'MXN' } }] };
  const html = render(CjPriceCell, { product });
  assert.match(html, /42 variantes de este producto/);
  assert.match(html, /Borradores conservados por variante \(1\)/);
  assert.match(html, /PANTS-XL/);
  assert.match(html, /395\.00/);
  assert.match(html, /value="295"/);
});

test('an expired session keeps the price draft on screen while disabling publication', () => {
  const product = { id: 'wp-dosalga-mexico-123', name: 'Camisa', saleCurrency: 'MXN', salePrice: 350,
    cjPriceProposal: { price: 420, currency: 'MXN', savedAt: 'saved', minDeliveryDays: 7, maxDeliveryDays: 14 } };
  const html = renderToStaticMarkup(React.createElement(AdminSessionContext.Provider, { value: { expired: true } },
    React.createElement(CjPriceCell, { product })));
  assert.match(html, /<fieldset disabled=""/);
  assert.match(html, /aria-label="Precio WooCommerce de Camisa"[^>]*value="420"/);
  assert.match(html, /value="7"/);
  assert.match(html, /value="14"/);
});

test('catalogue renders saved shipping and CJ variant costs when the parent fields are zero', () => {
  const product = { cjCostUsd: 0, shippingUsd: 0, variantFreight: {
    origin: 'CN', destination: 'México', method: 'CJ', variants: [
      { cjCostUsd: 3.5, routes: [{ method: 'CJ', shippingCost: 5.75 }] },
      { cjCostUsd: 4, routes: [{ method: 'CJ', shippingCost: 6.7 }] },
    ],
  } };
  const cost = render(CjCostCell, { product });
  const shipping = render(VariantFreight, { product });
  assert.match(cost, /\$3\.50 USD – \$4\.00 USD/);
  assert.match(shipping, /\$5\.75 USD – \$6\.70 USD/);
  assert.match(shipping, /2\/2 variantes confirmadas/);
  assert.doesNotMatch(cost + shipping, /\$0\.00/);
});

test('the price editor displays every known CJ row without opening freight details, even when shipping is unconfirmed', () => {
  const product = { name: 'Mini folding drone', saleCurrency: 'MXN', salePrice: 51.95,
    variantFreight: { method: '', variants: ['Battery', '4K Suit', 'Standard', '720P', '4K'].map((name, index) => ({
      vid: String(index), name, sku: `DRONE-${index}`, cjCostUsd: 2 + index, routes: [],
    })) } };
  const html = render(CjPriceCell, { product, as: 'div' });
  for (const item of product.variantFreight.variants) {
    assert.ok(html.includes(item.name));
    assert.ok(html.includes(item.sku));
  }
  assert.equal((html.match(/<tr>/g) || []).length, 6);
  assert.match(html, /Por confirmar/);
});

test('a saved per-variant draft restores individual prices and labels instead of replacing them with the parent price', () => {
  const product = { id: 'wp-dosalga-mexico-1', name: 'Camisa', saleCurrency: 'MXN', salePrice: 350,
    cjPriceProposal: { price: 390, currency: 'MXN', savedAt: '2026-12-02T12:00:00Z', variantPrices: [
      { id: 11, sku: 'SHIRT-M', title: 'M', price: 390 }, { id: 12, sku: 'SHIRT-XL', title: 'XL', price: 590 },
    ] } };
  const html = render(CjPriceCell, { product, as: 'div' });
  assert.match(html, /aria-label="Precio de variante SHIRT-M"[^>]*value="390"/);
  assert.match(html, /aria-label="Precio de variante SHIRT-XL"[^>]*value="590"/);
});

test('unlisted drafts show missing sale prices and indicative costs without presenting zero as a real price', () => {
  const product = { salePrice: 0, sourcePrice: 0, saleCurrency: 'MXN', cjCostUsd: 0,
    cjCatalogCostUsd: 4.5, catalogIntake: { needsWooListing: true } };
  const price = render(RailwayPriceCell, { product }) + render(SalePriceCell, { product, audit: { saleUsd: 0 } });
  assert.match(price, /Precio por definir/);
  assert.match(price, /agregar a WooCommerce/);
  assert.doesNotMatch(price, /0\.00|Precio final|Moneda por revisar/);
  const cost = render(CjCostCell, { product });
  assert.match(cost, /Costo por confirmar/);
  assert.match(cost, /Catálogo CJ: \$4\.50 USD · indicativo/);
});

test('existing validated sale prices retain their amounts, currency and publication history', () => {
  const product = { salePrice: 650, sourcePrice: 650, saleCurrency: 'MXN', sourceCurrency: 'MXN',
    priceRegistry: { verified: true }, wooPricePublication: { previousPrice: 600 } };
  const registry = render(RailwayPriceCell, { product });
  const sale = render(SalePriceCell, { product, audit: { saleUsd: 33.56 }, publishedCurrent: true });
  assert.match(registry, /MX\$650\.00 MXN/);
  assert.match(registry, /Moneda verificada por producto/);
  assert.match(sale, /Anterior: MX\$600\.00 MXN/);
  assert.match(sale, /\$33\.56 USD/);
  assert.match(sale, /Precio publicado en WooCommerce/);
});

test('the price editor shows the existing price even without CJ costs and never substitutes a calculated suggestion', () => {
  const product = { name: 'Cotton shirt', salePrice: 350, saleCurrency: 'MXN', shippingIncluded: true,
    minDeliveryDays: 7, maxDeliveryDays: 14, cjCostUsd: 0, shippingUsd: 0 };
  for (const item of [product, { ...product, cjCostUsd: 1, shippingUsd: 3, exchangeRate: 19.69 }]) {
    const editor = render(CjPriceCell, { product: item });
    assert.match(editor, /aria-label="Precio WooCommerce de Cotton shirt"[^>]*value="350"/);
  }
  const unpriced = render(CjPriceCell, { product: { ...product, salePrice: 0 } });
  assert.match(unpriced, /aria-label="Precio WooCommerce de Cotton shirt"[^>]*value=""/);
});

test('a saved draft is visible separately from the current sale price until publication', () => {
  const product = { name: 'Cotton shirt', salePrice: 350, saleCurrency: 'MXN',
    cjPriceProposal: { price: 420, currency: 'MXN', savedAt: '2026-11-26T12:00:00Z' } };
  assert.match(render(CjPriceCell, { product }), /aria-label="Precio WooCommerce de Cotton shirt"[^>]*value="420"/);
  const sale = render(SalePriceCell, { product, audit: { saleUsd: 17.78 } });
  assert.match(sale, /MX\$350\.00 MXN/);
  assert.match(sale, /Borrador: MX\$420\.00 MXN · sin publicar/);
});

test('source changes require review without claiming that the confirmed WooCommerce price was never published', () => {
  const product = { salePrice: 350, saleCurrency: 'MXN', pendingSourceChanges: true,
    cjPriceProposal: { price: 350, currency: 'MXN', savedAt: 'saved' },
    wooPricePublication: { state: 'woo_verified', price: 350, currency: 'MXN', proposalSavedAt: 'saved' } };
  const sale = render(SalePriceCell, { product, audit: { saleUsd: 17.78 }, publishedCurrent: false });
  assert.match(sale, /Precio publicado en WooCommerce/);
  assert.match(sale, /Datos de origen por revisar de nuevo/);
  assert.doesNotMatch(sale, /sin publicar/);
});

test('the screenshot US draft keeps its saved price and offers a concrete listing step instead of a failing publish action', () => {
  const product = { id: 'railway-us-import-source', name: 'Mens Casual Slim-fit Jacquard Knit',
    siteId: 'dosalga-usa', saleCurrency: 'USD', salePrice: 0,
    marketImport: { status: 'pending_us_review', sourceWooProductId: 123 },
    cjPriceProposal: { price: 30, currency: 'USD', savedAt: '2026-11-28T20:39:58Z',
      shippingIncluded: true, minDeliveryDays: 5, maxDeliveryDays: 11 } };
  const html = render(CjPriceCell, { product });
  assert.match(html, /value="30"/);
  assert.match(html, /No hay una ficha WooCommerce US vinculada/);
  assert.match(html, /Abrir CJ/);
  assert.match(html, /value="draft"/);
  assert.doesNotMatch(html, /value="publish"/);
  assert.doesNotMatch(html, /pendiente de publicar en WooCommerce/);
  assert.match(render(RailwayPriceCell, { product }), /Borrador · agregar/);

  const linked = render(CjPriceCell, { product: { ...product, id: 'wp-dosalga-usa-456' } });
  assert.match(linked, /value="30"/);
  assert.match(linked, /value="publish"/);
  assert.doesNotMatch(linked, /No hay una ficha WooCommerce/);
});

test('CJ drafts can retain a manual price without showing a WooCommerce publication action', () => {
  const product = { id: 'cj-dosalga-mexico-123', name: 'CJ draft', siteId: 'dosalga-mexico', saleCurrency: 'MXN',
    salePrice: 0, catalogIntake: { needsWooListing: true } };
  const html = render(CjPriceCell, { product });
  assert.match(html, /value="draft"/);
  assert.doesNotMatch(html, /value="publish"/);
  assert.match(html, /No hay una ficha WooCommerce MX vinculada/);
});

test('linked products keep their publication action while frozen and archived products keep only draft editing', () => {
  const product = { id: 'wp-dosalga-mexico-123', name: 'Shirt', saleCurrency: 'MXN', salePrice: 350 };
  assert.match(render(CjPriceCell, { product }), /value="publish"/);
  for (const state of [{ wooFrozen: true }, { archived: true }]) {
    const html = render(CjPriceCell, { product: { ...product, ...state } });
    assert.doesNotMatch(html, /value="publish"/);
  }
});
