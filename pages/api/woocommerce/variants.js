import { withAuth } from '@/lib/adminAuth';
import { databaseIsAvailable, listProducts } from '@/lib/productRepository';
import { listingIdentity } from '@/lib/cjPublication.mjs';
import { wooPublicationBlocker } from '@/lib/wooListing.mjs';
import { reviewWooPrice } from '@/services/woocommerce';

export const config = { maxDuration: 60 };

async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ message: 'Método no permitido' });
  if (!databaseIsAvailable()) return res.status(503).json({ message: 'La base de datos no está disponible.' });
  try {
    const product = (await listProducts()).find(item => item.id === req.query.productId);
    if (!product) return res.status(404).json({ message: 'Producto no encontrado.' });
    const blocker = wooPublicationBlocker(product);
    if (blocker) return res.status(409).json({ message: blocker });
    const review = await reviewWooPrice(listingIdentity(product), product.sku);
    return res.status(200).json({ targets: review.targets, productType: review.productType });
  } catch (error) {
    return res.status(502).json({ message: `No se pudieron cargar las variantes WooCommerce: ${error.message}` });
  }
}

export default withAuth(handler);
