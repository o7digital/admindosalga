import { useEffect, useRef, useState } from 'react';
import { calculateProductMargin, formatCurrency, formatPercent } from '@/lib/margins';
import { suggestCjPrice } from '@/lib/cjPricing.mjs';
import { freightDeliveryRange, freightRouteAmounts } from '@/lib/variantFreight.mjs';
import { variantEditorRows } from '@/lib/variantPricing.mjs';
import { sourceRevisionMap } from '@/lib/cjPublication.mjs';
import { isPublishedCurrent } from '@/lib/productAlerts.mjs';
import { needsWooListing, wooPublicationBlocker } from '@/lib/wooListing.mjs';
import { useAdminSession } from '@/lib/adminSessionContext';
import { isSessionError } from '@/lib/sessionFetch.mjs';

export default function CjPriceCell({ product, onSaved, onPublished, disabled, as: Container = 'td' }) {
  const { request: apiFetch, expired: sessionExpired } = useAdminSession();
  const saved = product.cjPriceProposal?.currency === product.saleCurrency ? product.cjPriceProposal : null;
  const delivery = freightDeliveryRange(product);
  const [shippingIncluded, setShippingIncluded] = useState(saved?.shippingIncluded ?? product.shippingIncluded ?? true);
  const currentPrice = Number(product.salePrice) > 0 ? product.salePrice : '';
  const [price, setPrice] = useState(saved?.price ?? currentPrice);
  const [variantMode, setVariantMode] = useState(Boolean(saved?.variantPrices?.length));
  const [targets, setTargets] = useState(saved?.variantPrices || product.wooPricePublication?.variantPrices || product.wooVariations || []);
  const [loadingVariants, setLoadingVariants] = useState(false);
  const [minDays, setMinDays] = useState(saved?.minDeliveryDays ?? delivery?.min ?? product.minDeliveryDays ?? '');
  const [maxDays, setMaxDays] = useState(saved?.maxDeliveryDays ?? delivery?.max ?? product.maxDeliveryDays ?? '');
  const touched = useRef(false);
  const etaTouched = useRef(false);
  const [ai, setAi] = useState(null);
  const [suggesting, setSuggesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [publication, setPublication] = useState(product.wooPricePublication || null);
  useEffect(() => { setPublication(product.wooPricePublication || null); }, [product.wooPricePublication]);
  const suggestion = suggestCjPrice(product, shippingIncluded);
  const margin = calculateProductMargin({ ...product, wooPricePublication: null, salePrice: Number(price), shippingIncluded });
  const unchanged = saved && Number(price) === saved.price && shippingIncluded === saved.shippingIncluded
    && Number(minDays) === saved.minDeliveryDays && Number(maxDays) === saved.maxDeliveryDays
    && Boolean(saved.variantPrices?.length) === variantMode
    && (!variantMode || targets.length === saved.variantPrices?.length && targets.every(item => saved.variantPrices.some(previous => previous.id === item.id && previous.sku === item.sku && Number(item.price) === previous.price)));
  const publishedCurrent = unchanged && isPublishedCurrent({ ...product, wooPricePublication: publication });
  const publicationBlocked = ['sending', 'unknown'].includes(publication?.state);
  const listingBlocker = wooPublicationBlocker(product);
  const pendingListing = needsWooListing(product);
  const rows = variantEditorRows(product, targets);
  const hasVariants = rows.length > 1 || product.wooType === 'variable' || (product.wooVariationCount || product.wooVariationIds?.length) > 0;

  const loadVariants = async () => {
    setLoadingVariants(true); setError('');
    try {
      const response = await apiFetch(`/api/woocommerce/variants?productId=${encodeURIComponent(product.id)}`, { cache: 'no-store' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'No se pudieron cargar las variantes.');
      const next = result.targets.map(item => {
        const previous = (variantMode || saved?.variantPrices?.length) && targets.find(target => target.id === item.id && target.sku === item.sku);
        return { ...item, price: previous?.price ?? item.price };
      });
      setTargets(next); setVariantMode(true); touched.current = true;
      setPrice(Math.min(...next.map(item => Number(item.price) || 0)) || '');
    } catch (failure) { if (!isSessionError(failure)) setError(failure.message); }
    finally { setLoadingVariants(false); }
  };

  const updateVariant = (id, value) => {
    touched.current = true;
    const next = targets.map(item => item.id === id ? { ...item, price: value } : item);
    setTargets(next);
    setPrice(Math.min(...next.map(item => Number(item.price) || 0)) || '');
  };

  useEffect(() => {
    if (!touched.current) {
      setPrice(saved?.price ?? currentPrice);
      setShippingIncluded(saved?.shippingIncluded ?? product.shippingIncluded ?? true);
      setVariantMode(Boolean(saved?.variantPrices?.length));
      if (saved?.variantPrices) setTargets(saved.variantPrices);
    }
  }, [saved?.savedAt, saved?.price, saved?.shippingIncluded, currentPrice, product.shippingIncluded]);
  useEffect(() => {
    if (!etaTouched.current) {
      setMinDays(saved?.minDeliveryDays ?? delivery?.min ?? product.minDeliveryDays ?? '');
      setMaxDays(saved?.maxDeliveryDays ?? delivery?.max ?? product.maxDeliveryDays ?? '');
    }
  }, [delivery?.min, delivery?.max, saved?.savedAt, saved?.minDeliveryDays, saved?.maxDeliveryDays, product.minDeliveryDays, product.maxDeliveryDays]);

  const suggestAi = async () => {
    setSuggesting(true); setError('');
    try {
      const response = await apiFetch('/api/ai/price-suggestion', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId: product.id, shippingIncluded }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Sugerencia no disponible.');
      touched.current = true; setPrice(result.price); setAi(result);
    } catch (failure) { if (!isSessionError(failure)) setError(failure.message); }
    finally { setSuggesting(false); }
  };

  const persistDraft = async () => {
    if (unchanged) return saved;
    const response = await apiFetch('/api/cj/price-proposal', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId: product.id, price: Number(price), currency: product.saleCurrency,
        shippingIncluded, minDeliveryDays: Number(minDays), maxDeliveryDays: Number(maxDays),
        ...(variantMode ? { variantPrices: targets.map(item => ({ id: Number(item.id), sku: item.sku || '', title: item.title || '', price: Number(item.price) })) } : {}) }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || 'No se pudo guardar.');
    touched.current = false;
    etaTouched.current = false;
    onSaved(product.id, result.proposal);
    return result.proposal;
  };
  const publishDraft = async proposal => {
    const response = await apiFetch('/api/woocommerce/publish-price', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId: product.id, savedAt: proposal.savedAt, confirmAllVariants: true,
        reviewedSourceRevisions: sourceRevisionMap(product.catalogSources) }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || 'No se pudo publicar en WooCommerce. El borrador permanece guardado.');
    setPublication(result.publication);
    onPublished?.(product.id, { ...result.publication, pendingSourceChanges: result.pendingSourceChanges });
  };
  const save = async event => {
    event.preventDefault();
    const publish = event.nativeEvent.submitter?.value === 'publish';
    if (publish && listingBlocker) { setError(listingBlocker); return; }
    setSaving(true); setError('');
    try {
      const proposal = await persistDraft();
      if (publish) await publishDraft(proposal);
    } catch (failure) { if (!isSessionError(failure)) setError(failure.message); }
    finally { setSaving(false); }
  };

  return <Container className={`cj-price-cell ${Container === 'div' ? 'product-price-editor' : ''}`}><form onSubmit={save} aria-label={`Actualizar el precio WooCommerce de ${product.name}`}>
    {listingBlocker && <p className="cj-price-note" role="status">{listingBlocker}{pendingListing && <> <a href="https://www.cjdropshipping.com/my.html#/products/connection" target="_blank" rel="noreferrer">Abrir CJ · productos de la tienda</a></>}</p>}
    {(product.wooVariationCount || product.wooVariationIds?.length) > 0 && <small className="cj-price-note">{variantMode ? 'Precios individuales para las' : 'El precio general se aplicará a las'} {product.wooVariationCount || product.wooVariationIds.length} variantes de este producto.</small>}
    {product.wooVariationDrafts?.length > 0 && <details className="cj-price-note"><summary>Borradores conservados por variante ({product.wooVariationDrafts.length})</summary>{product.wooVariationDrafts.map(item => <p key={item.id}>{item.sku} : {formatCurrency(item.proposal.price, item.proposal.currency)} · borrador anterior, no publicado por esta agrupación</p>)}</details>}
    <fieldset disabled={saving || suggesting || loadingVariants || disabled || sessionExpired}>
      {hasVariants && <div className="variant-editor-toolbar"><strong>Variantes · tallas, colores y estilos</strong><button type="button" className="btn secondary" disabled={Boolean(listingBlocker)} onClick={loadVariants}>{loadingVariants ? 'Cargando…' : variantMode ? 'Actualizar variantes WooCommerce' : 'Editar un precio por variante'}</button>{variantMode && <button type="button" className="btn secondary" onClick={() => { touched.current = true; setVariantMode(false); }}>Usar un precio general para todas</button>}</div>}
      {rows.length > 0 && <div className="variant-price-scroll"><table className="variant-price-table"><thead><tr><th>Variante / SKU</th><th>Costo CJ · USD</th><th>Envío · USD</th><th>Costo total · {product.saleCurrency}</th><th>Nuevo precio · {product.saleCurrency}</th><th>Margen</th></tr></thead><tbody>{rows.map(row => {
        const route = row.quote?.routes?.find(item => item.method === (row.quote.shippingMethod || product.variantFreight?.method));
        const amounts = row.quote ? freightRouteAmounts(product, row.quote, route) : null;
        const rowProduct = { ...product, variantFreight: null, cjCostUsd: row.quote?.cjCostUsd || 0, shippingUsd: amounts?.totalShippingUsd || 0, shippingIncluded, salePrice: Number(variantMode && row.target ? row.target.price : price) };
        const rowMargin = amounts?.confirmed ? calculateProductMargin(rowProduct) : null;
        const rowSuggestion = amounts?.confirmed ? suggestCjPrice({ ...rowProduct, shippingConfirmed: true }, shippingIncluded) : null;
        return <tr key={row.key}><td><strong>{row.name}</strong><small>{row.target?.sku || row.quote?.sku || 'Sin SKU'}</small>{row.quote && !row.target && <small>Variante CJ · carga WooCommerce para vincular por SKU</small>}</td>
          <td><strong>{row.quote?.cjCostUsd > 0 ? formatCurrency(row.quote.cjCostUsd, 'USD') : 'Por confirmar'}</strong></td>
          <td><strong>{amounts?.confirmed ? formatCurrency(amounts.totalShippingUsd, 'USD') : 'Por confirmar'}</strong><small>{route?.method || row.quote?.error || 'Sin cotización'}</small></td>
          <td><strong>{rowMargin ? formatCurrency(rowMargin.landedCost, product.saleCurrency) : 'Por confirmar'}</strong></td>
          <td>{variantMode && row.target ? <><input aria-label={`Precio de variante ${row.target.sku || row.name}`} type="number" min="0.01" max="99999999.99" step="0.01" required value={row.target.price ?? ''} onChange={event => updateVariant(row.target.id, event.target.value)} />{rowSuggestion !== null && <button className="cj-suggestion" type="button" onClick={() => updateVariant(row.target.id, rowSuggestion)}>35 %: {formatCurrency(rowSuggestion, product.saleCurrency)}</button>}</> : <strong>{variantMode ? 'SKU CJ sin vínculo' : Number(price) > 0 ? formatCurrency(price, product.saleCurrency) : 'Por definir'}<small>{variantMode ? 'Solo consulta' : 'Precio general'}</small></strong>}</td>
          <td className={rowMargin?.profit < 0 ? 'danger-text' : 'included'}><strong>{rowMargin && rowProduct.salePrice > 0 ? formatPercent(rowMargin.marginRate) : 'Por confirmar'}</strong></td></tr>;
      })}</tbody></table></div>}
      <div className="price-editor-fields">
      <label>{variantMode ? 'Precio desde' : 'Nuevo precio WooCommerce'} · {product.saleCurrency}<input aria-label={`Precio WooCommerce de ${product.name}`} type="number" min="0.01" max="99999999.99" step="0.01" required readOnly={variantMode} value={price} onChange={event => { touched.current = true; setAi(null); setPrice(event.target.value); }} /></label>
      <label className="cj-shipping-choice"><input type="checkbox" checked={shippingIncluded} onChange={event => { touched.current = true; setAi(null); setShippingIncluded(event.target.checked); }} />{shippingIncluded ? 'Envío incluido' : 'Envío cobrado por separado'}</label>
      <div className="cj-eta"><label>Plazo mínimo · días<input aria-label={`Plazo mínimo de entrega de ${product.name}`} type="number" min="1" max="365" step="1" required value={minDays} onChange={event => { etaTouched.current = true; setMinDays(event.target.value); }} /></label><label>Plazo máximo · días<input aria-label={`Plazo máximo de entrega de ${product.name}`} type="number" min={Number(minDays) || 1} max="365" step="1" required value={maxDays} onChange={event => { etaTouched.current = true; setMaxDays(event.target.value); }} /></label></div>
      </div>
      {delivery && <button type="button" className="cj-suggestion" onClick={() => { etaTouched.current = true; setMinDays(delivery.min); setMaxDays(delivery.max); }}>Usar los plazos CJ: {delivery.min}–{delivery.max} días<small>Método: {product.variantFreight.method}</small></button>}
      {!variantMode && (suggestion !== null ? <button className="cj-suggestion" type="button" onClick={() => { touched.current = true; setAi(null); setPrice(suggestion); }}>Precio calculado: {formatCurrency(suggestion, product.saleCurrency)}<small>Margen objetivo del 35 % · comisiones e impuestos configurados · variante más costosa</small></button> : <small className="cj-price-note">Completa los costos CJ y las cotizaciones por variante para sugerir un precio. También puedes ingresar el precio manualmente.</small>)}
      {!variantMode && suggestion !== null && Number(price) > 0 && <small className={margin.marginRate < 0.35 ? 'separate' : 'included'}>Margen estimado: {formatPercent(margin.marginRate)}</small>}
      {!variantMode && <button type="button" className="cj-suggestion" disabled={suggestion === null} onClick={suggestAi}>Sugerir y completar con IA</button>}
      {suggesting && <small role="status">Hugging Face…</small>}
      {ai && <small role="status">{ai.provider === 'huggingface' ? 'Hugging Face' : 'Cálculo alternativo · sin IA'} · {ai.reason} · FX {ai.exchangeRate} ({ai.fxDate}){ai.providerError && <span> {ai.providerError}</span>}</small>}
      <button type="submit" value="draft" className="cj-save" disabled={unchanged}>{saving ? 'Guardando…' : unchanged ? 'Borrador guardado' : 'Guardar borrador'}</button>
      {!listingBlocker && !publishedCurrent && <button type="submit" value="publish" className="cj-save" disabled={publicationBlocked}>{saving ? 'Publicando…' : product.pendingSourceChanges ? 'Revisar y volver a publicar este precio' : unchanged ? 'Publicar este precio en WooCommerce' : 'Guardar y publicar en WooCommerce'}</button>}
    </fieldset>
    <small className="cj-price-note" role="status">{listingBlocker ? (unchanged ? 'Borrador guardado · conservado hasta que la ficha WooCommerce esté disponible' : 'Puedes guardar este precio como borrador') : unchanged ? (publishedCurrent ? 'Precio confirmado abajo' : 'Borrador guardado · pendiente de publicar en WooCommerce') : 'Precio ingresado sin publicar · revisa los plazos y guarda o publica'}</small>
    {publishedCurrent && <p role="status" className="woo-confirmation">✓ Confirmado en WooCommerce: {formatCurrency(publication.price, publication.currency)}</p>}
    {publication && !publishedCurrent && publication.state !== 'woo_verified' && <p role="status" className="cj-price-note">{publication.message || 'Publicación en curso; no vuelvas a enviar el precio.'}</p>}
    {saved && <small>Guardado el {new Date(saved.savedAt).toLocaleString('es-MX')}</small>}
    {error && <p className="cj-price-error" role="alert"><strong>No se pudo completar la acción</strong><span>{error}</span></p>}
  </form></Container>;
}
