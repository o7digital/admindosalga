import { useEffect, useRef, useState } from 'react';
import { calculateProductMargin, formatCurrency, formatPercent } from '@/lib/margins';
import { suggestCjPrice } from '@/lib/cjPricing.mjs';
import { freightDeliveryRange } from '@/lib/variantFreight.mjs';
import { sourceRevisionMap } from '@/lib/cjPublication.mjs';
import { isPublishedCurrent } from '@/lib/productAlerts.mjs';
import { needsWooListing, wooPublicationBlocker } from '@/lib/wooListing.mjs';
import { useAdminSession } from '@/lib/adminSessionContext';
import { isSessionError } from '@/lib/sessionFetch.mjs';

export default function CjPriceCell({ product, onSaved, onPublished, disabled }) {
  const { request: apiFetch, expired: sessionExpired } = useAdminSession();
  const saved = product.cjPriceProposal?.currency === product.saleCurrency ? product.cjPriceProposal : null;
  const delivery = freightDeliveryRange(product);
  const [shippingIncluded, setShippingIncluded] = useState(saved?.shippingIncluded ?? product.shippingIncluded ?? true);
  const currentPrice = Number(product.salePrice) > 0 ? product.salePrice : '';
  const [price, setPrice] = useState(saved?.price ?? currentPrice);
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
  const margin = calculateProductMargin({ ...product, salePrice: Number(price), shippingIncluded });
  const unchanged = saved && Number(price) === saved.price && shippingIncluded === saved.shippingIncluded
    && Number(minDays) === saved.minDeliveryDays && Number(maxDays) === saved.maxDeliveryDays;
  const publishedCurrent = unchanged && isPublishedCurrent({ ...product, wooPricePublication: publication });
  const publicationBlocked = ['sending', 'unknown'].includes(publication?.state);
  const listingBlocker = wooPublicationBlocker(product);
  const pendingListing = needsWooListing(product);

  useEffect(() => {
    if (!touched.current) {
      setPrice(saved?.price ?? currentPrice);
      setShippingIncluded(saved?.shippingIncluded ?? product.shippingIncluded ?? true);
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
        shippingIncluded, minDeliveryDays: Number(minDays), maxDeliveryDays: Number(maxDays) }),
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

  return <td className="cj-price-cell"><form onSubmit={save} aria-label={`Actualizar el precio WooCommerce de ${product.name}`}>
    {listingBlocker && <p className="cj-price-note" role="status">{listingBlocker}{pendingListing && <> <a href="https://www.cjdropshipping.com/my.html#/products/connection" target="_blank" rel="noreferrer">Abrir CJ · productos de la tienda</a></>}</p>}
    {(product.wooVariationCount || product.wooVariationIds?.length) > 0 && <small className="cj-price-note">Este precio se aplicará a las {product.wooVariationCount || product.wooVariationIds.length} variantes de este producto.</small>}
    {product.wooVariationDrafts?.length > 0 && <details className="cj-price-note"><summary>Borradores conservados por variante ({product.wooVariationDrafts.length})</summary>{product.wooVariationDrafts.map(item => <p key={item.id}>{item.sku} : {formatCurrency(item.proposal.price, item.proposal.currency)} · borrador anterior, no publicado por esta agrupación</p>)}</details>}
    <fieldset disabled={saving || suggesting || disabled || sessionExpired}>
      <label>Precio WooCommerce · {product.saleCurrency}<input aria-label={`Precio WooCommerce de ${product.name}`} type="number" min="0.01" max="99999999.99" step="0.01" required value={price} onChange={event => { touched.current = true; setAi(null); setPrice(event.target.value); }} /></label>
      <label className="cj-shipping-choice"><input type="checkbox" checked={shippingIncluded} onChange={event => { touched.current = true; setAi(null); setShippingIncluded(event.target.checked); }} />{shippingIncluded ? 'Envío incluido' : 'Envío cobrado por separado'}</label>
      <div className="cj-eta"><label>Plazo mínimo · días<input aria-label={`Plazo mínimo de entrega de ${product.name}`} type="number" min="1" max="365" step="1" required value={minDays} onChange={event => { etaTouched.current = true; setMinDays(event.target.value); }} /></label><label>Plazo máximo · días<input aria-label={`Plazo máximo de entrega de ${product.name}`} type="number" min={Number(minDays) || 1} max="365" step="1" required value={maxDays} onChange={event => { etaTouched.current = true; setMaxDays(event.target.value); }} /></label></div>
      {delivery && <button type="button" className="cj-suggestion" onClick={() => { etaTouched.current = true; setMinDays(delivery.min); setMaxDays(delivery.max); }}>Usar los plazos CJ: {delivery.min}–{delivery.max} días<small>Método: {product.variantFreight.method}</small></button>}
      {suggestion !== null ? <button className="cj-suggestion" type="button" onClick={() => { touched.current = true; setAi(null); setPrice(suggestion); }}>Precio calculado: {formatCurrency(suggestion, product.saleCurrency)}<small>Margen objetivo del 35 % · comisiones e impuestos configurados · variante más costosa</small></button> : <small className="cj-price-note">Completa los costos CJ y las cotizaciones por variante para sugerir un precio. También puedes ingresar el precio manualmente.</small>}
      {suggestion !== null && Number(price) > 0 && <small className={margin.marginRate < 0.35 ? 'separate' : 'included'}>Margen estimado: {formatPercent(margin.marginRate)}</small>}
      <button type="button" className="cj-suggestion" disabled={suggestion === null} onClick={suggestAi}>Sugerir y completar con IA</button>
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
  </form></td>;
}
