import { withAuth } from '@/lib/adminAuth';
import { databaseIsAvailable, listProducts, beginWooPricePublication, finishWooPricePublication, stageRailwayPricePublication } from '@/lib/productRepository';
import { listingIdentity, sourceRevisionsMatch } from '@/lib/cjPublication.mjs';
import { hasWooWriteCredentials, publishWooPrice, reviewWooPrice } from '@/services/woocommerce';
import { wooPublicationBlocker } from '@/lib/wooListing.mjs';
import { wooPriceTargets } from '@/lib/variantPricing.mjs';

export const config = { maxDuration: 60 };

async function handler(req, res) {
  if (!['GET', 'POST'].includes(req.method)) return res.status(405).json({ message: 'Método no permitido' });
  if (!databaseIsAvailable()) return res.status(503).json({ message: 'PostgreSQL is required.' });

  let operation;
  let productId;
  try {
    productId = req.method === 'GET' ? req.query.productId : req.body?.productId;
    const product = (await listProducts()).find(item => item.id === productId);
    if (!product) return res.status(404).json({ message: 'Product not found.' });
    const blocker = wooPublicationBlocker(product);
    if (blocker) return res.status(409).json({ message: blocker });
    if (req.method === 'POST' && !sourceRevisionsMatch(req.body?.reviewedSourceRevisions, product.catalogSources)) {
      return res.status(409).json({ message: 'Los datos de origen cambiaron desde la última consulta. Actualiza el producto y revisa los cambios antes de publicar.' });
    }

    const identity = listingIdentity(product);
    const proposal = product.cjPriceProposal;
    if (!proposal) throw new Error('Save a price proposal first.');
    if (product.saleCurrency !== proposal.currency) throw new Error('The saved Railway listing currency no longer matches this price proposal. Reload the catalogue.');
    if (proposal.currency !== identity.currency) throw new Error(`Price currency must be ${identity.currency} for this WooCommerce store.`);
    if (!hasWooWriteCredentials(identity.market)) throw new Error(`WooCommerce ${identity.market} write credentials are missing.`);

    const review = await reviewWooPrice(identity, product.sku);
    const targets = wooPriceTargets(review.targets, proposal.price, proposal.variantPrices);
    if (req.method === 'GET') {
      return res.status(200).json({
        store: identity.host,
        price: proposal.price,
        currency: proposal.currency,
        savedAt: proposal.savedAt,
        variants: review.targets,
        message: 'This price will be written directly to WooCommerce. CJ will not be changed.',
      });
    }

    if (req.body?.savedAt !== proposal.savedAt || req.body?.confirmAllVariants !== true) {
      throw new Error('Review the current proposal and confirm all WooCommerce variations first.');
    }
    operation = await beginWooPricePublication(productId, proposal.savedAt);
    if (!operation) return res.status(409).json({ message: 'Another publication is running or this proposal was already published. Reload before retrying.' });
    await stageRailwayPricePublication(productId, proposal, 'woocommerce');

    const woo = await publishWooPrice(identity, proposal.price, product.sku, {
      currency: product.saleCurrency,
      sourceCurrency: product.sourceCurrency,
      exchangeRate: proposal.exchangeRate || product.exchangeRate,
      variantPrices: proposal.variantPrices,
    });
    const verified = woo.currencyVerified && woo.updated.length === targets.length && targets.every(target =>
      woo.updated.some(item => String(item.id) === String(target.id) && Number(item.price) === Number(target.nextPrice)));
    if (!verified) throw new Error('WooCommerce did not confirm the new price on every product or variation.');

    const publication = {
      state: 'woo_verified',
      message: `WooCommerce updated and verified (${woo.updated.length} price${woo.updated.length === 1 ? '' : 's'}). CJ was not changed.`,
      at: new Date().toISOString(),
      proposalSavedAt: proposal.savedAt,
      previousPrice: Number(product.salePrice),
      price: proposal.price,
      currency: proposal.currency,
      exchangeRate: proposal.exchangeRate || product.exchangeRate,
      shippingIncluded: proposal.shippingIncluded,
      minDeliveryDays: proposal.minDeliveryDays,
      maxDeliveryDays: proposal.maxDeliveryDays,
      wooVerified: true,
      wooUpdated: woo.updated.length,
      ...(proposal.variantPrices ? { variantPrices: proposal.variantPrices } : {}),
    };
    const sourceReview = await finishWooPricePublication(productId, operation, publication, product.catalogSources);
    return res.status(200).json({ publication, ...sourceReview });
  } catch (error) {
    if (operation) {
      await finishWooPricePublication(productId, operation, {
        state: 'failed', message: error.message, at: new Date().toISOString(), price: null,
      }).catch(() => {});
    }
    return res.status(502).json({ message: error.message || 'WooCommerce price publication failed.' });
  }
}

export default withAuth(handler);
