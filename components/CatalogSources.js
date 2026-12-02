const labels = { name: 'Nombre', subtitle: 'Subtítulo', sku: 'SKU', image: 'Imagen', category: 'Categoría', price: 'Precio de la tienda', currency: 'Moneda de la tienda',
  costUsd: 'Costo del catálogo CJ en USD (indicativo)', status: 'Estado en la tienda', stock: 'Inventario', stockStatus: 'Disponibilidad' };
const statuses = { publish: 'Publicado', draft: 'Borrador', pending: 'Pendiente', private: 'Privado', trash: 'Papelera',
  instock: 'Disponible', outofstock: 'Agotado', onbackorder: 'Sobre pedido' };

export default function CatalogSources({ product }) {
  const sources = Object.entries(product.catalogSources || {});
  if (!sources.length) return null;
  return <details className="catalog-source-details">
    <summary>{product.pendingSourceChanges ? '⚠ Cambios de origen por revisar' : 'Últimos datos de origen'}</summary>
    {sources.map(([source, snapshot]) => <div key={source}>
      <strong>{source === 'cj-my-products' ? 'CJ · My Products' : source.toUpperCase()}</strong>
      <small>{new Date(snapshot.receivedAt).toLocaleString('es-MX')}</small>
      <dl>{Object.entries(snapshot.data).map(([key, value]) => <div key={key}>
        <dt>{labels[key] || key}{snapshot.changedFields?.includes(key) ? ' · modificado' : ''}</dt>
        <dd>{key === 'image' && /^https?:\/\//.test(value) ? <a href={value} target="_blank" rel="noreferrer">Ver la imagen de origen</a> : ['status', 'stockStatus'].includes(key) ? statuses[value] || value || 'Sin confirmar' : value ?? 'Sin confirmar'}</dd>
      </div>)}</dl>
    </div>)}
    {product.pendingSourceChanges && <p>Revisa estos datos y los costos de producto y envío; después vuelve a publicar el precio para validar la actualización. El precio validado se conserva hasta que decidas cambiarlo.</p>}
  </details>;
}
