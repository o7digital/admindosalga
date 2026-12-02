import { cjCostSummary, parseCjPrice } from '@/lib/cjData.mjs';
import { formatCurrency } from '@/lib/margins';
import { needsWooListing } from '@/lib/wooListing.mjs';

export function RailwayPriceCell({ product }) {
  const hasPrice = Number(product.salePrice) > 0;
  return <td data-label="Precio Railway / origen">
    <span className={`currency-pill ${product.currencyMismatch ? 'currency-mismatch' : ''}`}>{product.saleCurrency}</span>
    <strong className="railway-price-value">{hasPrice ? formatCurrency(product.salePrice, product.saleCurrency) : 'Precio por definir'}</strong>
    {hasPrice ? <>
      <small className="currency-source">Origen Railway: {formatCurrency(product.sourcePrice, product.sourceCurrency)}</small>
      <small className="currency-source">Final Railway: {formatCurrency(product.salePrice, product.saleCurrency)}</small>
      <small className={product.priceRegistry?.verified ? 'included' : 'danger-text'}>{product.priceRegistry?.verified ? '● Moneda verificada por producto' : '⚠ Moneda por revisar'}</small>
    </> : <small>{needsWooListing(product) ? 'Borrador · agregar a WooCommerce para este mercado' : 'Falta el precio de venta'}</small>}
    {product.priceImportRule === 'caps-native-mxn-v1' && <small className="currency-source native-price-rule">CAPS · precio original en MXN</small>}
    {product.currencyMismatch && <small className="danger-text">Se espera {product.expectedStoreCurrency}</small>}
  </td>;
}

export function CjCostCell({ product }) {
  const cost = cjCostSummary(product);
  const indicative = parseCjPrice(product.cjCatalogCostUsd);
  return <td className="number" data-label="Costo CJ · USD">
    <strong>{cost ? cost.min === cost.max ? formatCurrency(cost.min, 'USD') : `${formatCurrency(cost.min, 'USD')} – ${formatCurrency(cost.max, 'USD')}` : 'Costo por confirmar'}</strong>
    {cost?.source === 'variants' && <small>Costos CJ por variante · {cost.confirmed}/{cost.total} registradas</small>}
    {!cost && indicative > 0 && <small>Catálogo CJ: {formatCurrency(indicative, 'USD')} · indicativo</small>}
    <small>Costo CJ original: {product.cjOriginalCostUsd > 0 ? formatCurrency(product.cjOriginalCostUsd, product.cjOriginalCostCurrency || 'USD') : 'por importar'}</small>
    <small>{product.cjOriginalCostAt ? `Primer registro: ${new Date(product.cjOriginalCostAt).toLocaleDateString('es-MX')}` : product.cjSku || product.pid}</small>
  </td>;
}

export function SalePriceCell({ product, audit, publishedCurrent }) {
  const hasPrice = Number(product.salePrice) > 0;
  const publication = product.wooPricePublication;
  const variantPrices = publication?.state === 'woo_verified' && Number(publication.price) === Number(product.salePrice)
    ? publication.variantPrices?.map(item => item.price) : null;
  const priceRange = variantPrices?.length && Math.max(...variantPrices) !== Math.min(...variantPrices)
    ? `${formatCurrency(Math.min(...variantPrices), product.saleCurrency)} – ${formatCurrency(Math.max(...variantPrices), product.saleCurrency)}` : null;
  const verifiedPrice = publishedCurrent || (hasPrice && publication?.state === 'woo_verified'
    && Number(publication.price) === Number(product.salePrice) && publication.currency === product.saleCurrency);
  const draftPending = product.cjPriceProposal?.currency === product.saleCurrency
    && !(verifiedPrice && publication?.proposalSavedAt === product.cjPriceProposal.savedAt);
  return <td className="number" data-label="Precio de venta actual">
    <small className="new-sale-label">{hasPrice ? 'Precio final' : 'Precio de venta'}</small>
    <strong className="new-sale-price">{hasPrice ? priceRange || formatCurrency(product.salePrice, product.saleCurrency) : 'Precio por definir'}</strong>
    {priceRange && <small>Precio individual por variante</small>}
    {verifiedPrice && <small className="included">✓ Precio publicado en WooCommerce</small>}
    {verifiedPrice && product.pendingSourceChanges && <small className="separate">Datos de origen por revisar de nuevo</small>}
    {draftPending && <small className="separate">Borrador: {formatCurrency(product.cjPriceProposal.price, product.cjPriceProposal.currency)} · sin publicar</small>}
    {publishedCurrent && <small className="old-sale-price">Anterior: {formatCurrency(product.wooPricePublication.previousPrice ?? product.previousSalePrice ?? product.sourcePrice, product.saleCurrency)}</small>}
    {hasPrice && product.saleCurrency === 'MXN' && <small className="usd-equivalent">≈ {formatCurrency(audit.saleUsd, 'USD')} · precio de venta</small>}
    {hasPrice && <small className="price-origin-railway">Precio original Railway: {formatCurrency(product.sourcePrice, product.sourceCurrency)}</small>}
    <small className={product.shippingIncluded ? 'included' : 'separate'}>{product.shippingIncluded === true ? '● Envío incluido en el precio de venta' : product.shippingIncluded === false ? '○ Envío cobrado por separado' : 'Inclusión del envío sin confirmar'}</small>
  </td>;
}
