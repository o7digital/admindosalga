import test from 'node:test';
import assert from 'node:assert/strict';
import { needsWooListing, wooListingIdentity, wooPublicationBlocker } from '../lib/wooListing.mjs';
import { listingIdentity } from '../lib/cjPublication.mjs';

const draft = { id: 'railway-us-import-source', siteId: 'dosalga-usa', saleCurrency: 'USD',
  marketImport: { status: 'pending_us_review', sourceWooProductId: 123 },
  cjPriceProposal: { price: 30, currency: 'USD', savedAt: 'saved' } };

test('historical MX-to-US drafts require a target listing and never use the source MX identity', () => {
  assert.equal(needsWooListing(draft), true);
  assert.equal(wooListingIdentity(draft), null);
  assert.match(wooPublicationBlocker(draft), /No hay una ficha WooCommerce US vinculada/);
  assert.throws(() => listingIdentity(draft), /No hay una ficha WooCommerce vinculada/);
  assert.equal(draft.cjPriceProposal.price, 30);
});

test('a draft adopted by the US shop becomes publishable even with historical import metadata', () => {
  const linked = { ...draft, id: 'wp-dosalga-usa-456', catalogIntake: { needsWooListing: true } };
  assert.equal(needsWooListing(linked), false);
  assert.equal(wooPublicationBlocker(linked), null);
  assert.deepEqual(listingIdentity(linked), { productId: '456', market: 'US', currency: 'USD', host: 'wp-dosalga-us.o7digitalgroup.com' });
});

test('price publication refuses archived, frozen and unlinked listings without changing their identities', () => {
  const linked = { id: 'wp-dosalga-mexico-123' };
  assert.match(wooPublicationBlocker({ ...linked, archived: true }), /archivado/);
  assert.match(wooPublicationBlocker({ ...linked, status: 'archived' }), /archivado/);
  assert.match(wooPublicationBlocker({ ...linked, wooFrozen: true }), /Venta bloqueada/);
  assert.equal(wooPublicationBlocker(linked), null);
  assert.match(wooPublicationBlocker({ id: 'manual-product' }), /No hay una ficha WooCommerce MX vinculada/);
  assert.equal(wooListingIdentity({ id: 'wp-dosalga-usa-0' }), null);
});
