import VariantFreight from './VariantFreight';
import CjPriceCell from './CjPriceCell';
import CatalogSources from './CatalogSources';
import { RailwayPriceCell, CjCostCell, SalePriceCell } from './ProductPriceCells';
import { productRowClass, isPublishedCurrent } from '@/lib/productAlerts.mjs';
import { productSubtitle, productType } from '@/lib/catalogueFilters.mjs';
import { needsWooListing, wooListingIdentity } from '@/lib/wooListing.mjs';
import { formatCurrency } from '@/lib/margins';

export default function CatalogueProductCard({ product, audit, market, visual, onEdit, onFreight, onSaved, onPublished,
  onFocus, onBlock, blocking, onCompetitor, disabled }) {
  const published = isPublishedCurrent(product);
  const publication = product.wooPricePublication;
  const type = productType(product);
  return <article className={`catalogue-product ${productRowClass(product, audit)}`} onFocusCapture={onFocus} aria-label={product.name}>
    <header className="catalogue-product-head">
      <div className="product-cell">{visual}<div><h2>{product.productUrl ? <a href={product.productUrl} target="_blank" rel="noreferrer">{product.name}</a> : product.name}</h2>
        <p>{product.brand} · {product.sku}</p>{productSubtitle(product) && <p>{productSubtitle(product)}</p>}
        <div className="product-tags"><span className="market-badge">{market}</span><span>{type === 'variable' ? 'Con variantes' : type === 'simple' ? 'Simple' : type}</span>
          <span className={published ? 'included' : 'separate'}>{product.wooFrozen ? 'Venta bloqueada' : needsWooListing(product) ? 'Borrador · agregar a WooCommerce' : published ? '✓ Validado' : 'Por revisar'}</span>
          {publication?.state === 'woo_verified' && publication.at && <span>Última validación: {new Date(publication.at).toLocaleString('es-MX')}</span>}
        </div>
      </div></div>
      <button type="button" className="btn secondary" onClick={() => onEdit(product)}>Editar producto</button>
    </header>
    {audit.issues.length > 0 && <p className="catalogue-product-alert">⚠ {audit.issues[0].message}</p>}
    <div className="product-money-scroll"><table className="product-money-table"><thead><tr><th>Costo CJ · USD</th><th>Costo de envío · USD</th><th>Precio de venta actual</th><th>Precio Railway / origen</th></tr></thead><tbody><tr>
      <CjCostCell product={product} /><td className="shipping-cost-cell" data-label="Costo de envío · USD"><VariantFreight product={product} onUpdated={onFreight} /></td>
      <SalePriceCell product={product} audit={audit} publishedCurrent={published} /><RailwayPriceCell product={product} />
    </tr></tbody></table></div>
    <div className="catalogue-editor-head"><h3>Editar y validar precios</h3><span>Costos, envío y precio por variante en la misma línea</span></div>
    <CjPriceCell as="div" key={`${product.id}-${product.saleCurrency}`} product={product} onSaved={onSaved} onPublished={onPublished} disabled={disabled} />
    <details className="catalogue-product-details"><summary>Más detalles · inventario, origen y competencia</summary><div className="catalogue-details-grid">
      <div><strong>Inventario: {product.stock}</strong><p>{product.shippingOrigin} → {product.shippingDestination}</p><p>{product.transportMethod} · {product.minDeliveryDays}–{product.maxDeliveryDays} días</p><p>Última sincronización CJ: {product.lastCjSyncAt ? new Date(product.lastCjSyncAt).toLocaleString('es-MX') : 'Pendiente'}</p></div>
      <div><CatalogSources product={product} />{!product.wooFrozen && wooListingIdentity(product) && <button type="button" className="block-sale-button" disabled={blocking} onClick={() => onBlock(product)}>{blocking ? 'Bloqueando…' : 'Bloquear la venta'}</button>}</div>
      {['Temu', 'Amazon'].map(name => {
        const offer = product.competitors?.[name.toLowerCase()];
        return <button className="btn secondary" key={name} onClick={() => onCompetitor(product, name)}>{name} · {offer ? formatCurrency(offer.price, offer.currencyCode || product.saleCurrency) : 'Agregar precio'}</button>;
      })}
    </div></details>
  </article>;
}
