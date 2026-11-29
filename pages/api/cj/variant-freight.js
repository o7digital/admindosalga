import { withAuth } from '@/lib/adminAuth';
import { commonFreightMethod, selectFreightMethod } from '@/lib/variantFreight.mjs';
import { isCjRateLimit, isCjAccessDisabled } from '@/lib/cjRequestQueue.mjs';
import { databaseIsAvailable, listProducts, saveVariantFreight } from '@/lib/productRepository';
import { getCjFreightVariants, getLogistics } from '@/services/cjdropshipping';

export const config = { maxDuration: 60 };

async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ message: 'Método no permitido' });
  if (!databaseIsAvailable()) return res.status(503).json({ message: 'Se requiere PostgreSQL para guardar las cotizaciones.' });
  try {
    const product = (await listProducts()).find(item => item.id === req.body?.productId);
    if (!product) return res.status(404).json({ message: 'Producto no encontrado.' });
    let freight = product.variantFreight;
    if (req.body.action === 'start') {
      const variants = await getCjFreightVariants(product);
      if (!variants.length) throw new Error('CJ no devolvió variantes.');
      for (const variant of variants) {
        const previous = freight?.variants?.find(item => item.vid === variant.vid);
        if (previous?.shippingMethod) variant.shippingMethod = previous.shippingMethod;
      }
      freight = { variants, method: product.variantFreight?.method || '', origin: 'CN', destination: product.shippingDestination || (product.siteId === 'dosalga-usa' ? 'USA' : 'México'), capturedAt: new Date().toISOString() };
    } else if (req.body.action === 'quote') {
      if (!freight || freight.capturedAt !== req.body.capturedAt) return res.status(409).json({ message: 'La sesión de cotizaciones cambió. Reinicia la sincronización.' });
      const variant = freight.variants.find(item => item.vid === req.body.vid);
      if (!variant) return res.status(400).json({ message: 'Variante desconocida.' });
      try {
        variant.routes = await getLogistics(variant, freight.destination);
        variant.error = variant.routes.length ? null : 'No hay rutas disponibles';
      } catch (error) {
        if (isCjRateLimit(error) || isCjAccessDisabled(error)) throw error;
        variant.routes = []; variant.error = error.message;
      }
      variant.quotedAt = new Date().toISOString();
      if (!freight.method) freight.method = variant.routes[0]?.method || '';
      freight.method = commonFreightMethod(freight);
    } else if (req.body.action === 'method') {
      if (req.body.capturedAt && req.body.capturedAt !== freight?.capturedAt) return res.status(409).json({ message: 'La sesión de cotizaciones cambió. Reinicia la sincronización.' });
      if (req.body.vid !== undefined && typeof req.body.vid !== 'string') return res.status(400).json({ message: 'Variante desconocida.' });
      try { freight = selectFreightMethod(freight, req.body.method, req.body.vid); }
      catch (error) { return res.status(400).json({ message: error.message }); }
    } else return res.status(400).json({ message: 'Acción desconocida.' });
    if (!await saveVariantFreight(product.id, freight)) throw new Error('No se pudo guardar la cotización.');
    res.status(200).json({ freight });
  } catch (error) {
    if (isCjAccessDisabled(error)) {
      return res.status(403).json({ code: 'CJ_ACCESS_DISABLED',
        message: 'CJ desactivó el acceso API de tu cuenta. Reactívalo en CJ y vuelve a cargar el envío por variante.',
        actionUrl: 'https://www.cjdropshipping.com/my.html#/authorize/APIStores' });
    }
    if (isCjRateLimit(error)) {
      res.setHeader('Retry-After', '5');
      return res.status(429).json({ retryable: true, message: 'CJ está ocupado temporalmente. Se reintentará en 5 segundos…' });
    }
    return res.status(502).json({ message: error.message || 'Cotización CJ no disponible.' });
  }
}

export default withAuth(handler);
