import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { freightRouteAmounts, variantFreightSummary } from '@/lib/variantFreight.mjs';
import { calculateProductMargin, formatCurrency, formatPercent } from '@/lib/margins';
import { useAdminSession } from '@/lib/adminSessionContext';
import { isSessionError } from '@/lib/sessionFetch.mjs';

export default function VariantFreight({ product, onUpdated }) {
  const { request: apiFetch } = useAdminSession();
  const running = useRef(false);
  const dialog = useRef(null);
  const opener = useRef(null);
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const [compare, setCompare] = useState(false);
  useEffect(() => {
    if (!open) return;
    const element = dialog.current;
    const previousOverflow = document.body.style.overflow;
    element.showModal();
    document.body.style.overflow = 'hidden';
    return () => {
      element.close();
      document.body.style.overflow = previousOverflow;
      opener.current?.focus({ preventScroll: true });
    };
  }, [open]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const [actionUrl, setActionUrl] = useState('');
  const freight = product.variantFreight;
  const summary = variantFreightSummary(product);
  const methods = [...new Set(freight?.variants?.flatMap(item => item.routes?.map(route => route.method) || []) || [])];
  const request = async (body, attempt = 0) => {
    const response = await apiFetch('/api/cj/variant-freight', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ productId: product.id, ...body }) });
    const result = await response.json();
    if (response.status === 429 && result.retryable && attempt < 2) {
      setProgress('CJ ocupado · reintentando…');
      await new Promise(resolve => setTimeout(resolve, 5000));
      return request(body, attempt + 1);
    }
    if (!response.ok) {
      if (result.code === 'CJ_ACCESS_DISABLED') setActionUrl('https://www.cjdropshipping.com/my.html#/authorize/APIStores');
      throw new Error(result.message || 'Cotización no disponible');
    }
    onUpdated(product.id, result.freight);
    return result.freight;
  };
  const sync = async () => {
    if (running.current) return;
    running.current = true;
    setBusy(true); setError(''); setActionUrl(''); setProgress('Cargando variantes…');
    try {
      const incomplete = freight?.variants?.some(variant => !variant.quotedAt);
      const session = incomplete ? freight : await request({ action: 'start' });
      const pending = session.variants.filter(variant => !variant.quotedAt);
      for (const [index, variant] of pending.entries()) {
        setProgress(`${index + 1}/${pending.length}`);
        await request({ action: 'quote', vid: variant.vid, capturedAt: session.capturedAt });
      }
    } catch (failure) { if (!isSessionError(failure)) setError(failure.message); }
    finally { running.current = false; setBusy(false); setProgress(''); }
  };
  const syncLabel = busy ? `Cotizaciones CJ ${progress}` : freight?.variants?.some(variant => !variant.quotedAt) ? 'Reanudar las cotizaciones CJ' : summary ? 'Actualizar las cotizaciones CJ' : 'Cargar las cotizaciones CJ';
  const changeMethod = async (method, vid) => {
    setBusy(true); setError('');
    try { await request({ action: 'method', method, ...(vid ? { vid } : {}), capturedAt: freight.capturedAt }); }
    catch (failure) { if (!isSessionError(failure)) setError(failure.message); }
    finally { setBusy(false); }
  };
  const feedback = <>{error && <p className="danger-text" role="alert">{error}</p>}{actionUrl && <a href={actionUrl} target="_blank" rel="noreferrer">Reactivar el acceso API en CJ</a>}</>;
  return <div className="variant-freight">
    {summary ? <><strong className="shipping-cost-value">{summary.min === null ? 'Envío sin confirmar' : summary.min === summary.max ? formatCurrency(summary.min, 'USD') : `${formatCurrency(summary.min, 'USD')} – ${formatCurrency(summary.max, 'USD')}`}</strong><small>{freight.origin} → {freight.destination} · cantidad 1 por SKU</small><small className={summary.complete ? 'included' : 'danger-text'}>{summary.confirmed}/{summary.rows.length} variantes confirmadas{!summary.complete && ' · rango provisional'}</small></> : <><strong className="shipping-cost-value">{product.shippingConfirmed || Number(product.shippingUsd) > 0 ? formatCurrency(product.shippingUsd, 'USD') : 'Envío por confirmar'}</strong><small>{product.shippingDestination} · cotizaciones por variante pendientes de cargar</small></>}
    <button ref={opener} type="button" className="btn secondary" onClick={() => { setOpen(true); if (!freight && !running.current) sync(); }}>Detalle del costo de envío por variante{busy ? ` · ${progress}` : ''}</button>
    {!open && error && <small className="danger-text">{error}</small>}
    {open && createPortal(<dialog ref={dialog} className="freight-modal" aria-labelledby={titleId} onCancel={() => setOpen(false)} onClick={event => { if (event.target === event.currentTarget) setOpen(false); }}>
      <header className="freight-modal-head"><div><h2 id={titleId}>Costo de envío por variante · USD</h2><p>{product.name}</p></div><button type="button" className="freight-close" aria-label="Cerrar los detalles de envío" onClick={() => setOpen(false)}>×</button></header>
      <div className="freight-modal-toolbar">
        <label>Método predeterminado · todas las variantes<select value={freight?.method || ''} disabled={busy || !methods.length} onChange={event => changeMethod(event.target.value)}>{!freight?.method && <option value="">Por confirmar</option>}{freight?.method && !methods.includes(freight.method) && <option>{freight.method}</option>}{methods.map(method => <option key={method}>{method}</option>)}</select></label>
        <button type="button" className="btn secondary" disabled={busy} onClick={sync}>{syncLabel}</button>
        <button type="button" className="btn secondary" disabled={!summary} aria-pressed={compare} onClick={() => setCompare(value => !value)}>{compare ? 'Ver el método seleccionado' : 'Comparar todos los métodos'}</button>
      </div>
      <div className="freight-modal-status" role="status">{freight ? <><strong>China → {freight.destination} · cantidad 1 por variante</strong><span>{summary?.confirmed || 0}/{freight.variants.length} variantes confirmadas</span><span>Costos de envío en USD</span><span>Cotización del {new Date(freight.capturedAt).toLocaleString('es-MX')}</span></> : <span>Cargando variantes…</span>}</div>
      {freight && <p className="freight-destination-note">Para comparar con CJ, usa el mismo destino ({freight.destination}), SKU y método de envío. Cada línea utiliza su propia cotización de envío.</p>}
      {error && <div className="freight-modal-feedback">{feedback}</div>}
      <div className="freight-modal-scroll">
        {summary ? <table className="freight-detail-table"><thead><tr><th>Variante</th><th>SKU</th><th>Método CJ</th><th>Costo CJ · USD</th><th className="freight-fx-column">Costo de envío · USD</th><th>Comisiones CJ · USD</th><th>Total · USD</th><th>Total · MXN</th><th>Plazo · días</th><th>Margen estimado</th></tr></thead><tbody>
          {summary.rows.flatMap(row => {
            const routes = compare ? row.routes?.length ? row.routes : [null] : [row.route];
            return routes.map((route, index) => {
              const amounts = freightRouteAmounts(product, row, route);
              const margin = amounts.confirmed && (product.saleCurrency === 'USD' || amounts.exchangeRate) ? calculateProductMargin({ ...product, variantFreight: null, cjCostUsd: row.cjCostUsd, shippingUsd: amounts.totalShippingUsd }) : null;
              const selectedMethod = row.shippingMethod || freight.method;
              return <tr key={`${row.vid}-${index}`}>
                <td>{row.name}</td><td>{row.sku}</td>
                <td>{compare ? <>{route?.method || '—'}{route?.method === selectedMethod && <small className="included">Método seleccionado</small>}</> : <select aria-label={`Método CJ para ${row.sku}`} value={selectedMethod || ''} disabled={busy || !row.routes?.length} onChange={event => changeMethod(event.target.value, row.vid)}>
                  {!row.routes?.some(item => item.method === selectedMethod) && <option value={selectedMethod || ''}>{selectedMethod || 'Por confirmar'} · sin cotización</option>}
                  {row.routes?.map(item => <option key={item.method} value={item.method}>{item.method}</option>)}
                </select>}{row.shippingMethod && <small>Selección para este SKU</small>}</td>
                <td>{row.cjCostUsd > 0 ? formatCurrency(row.cjCostUsd, 'USD') : 'Por confirmar'}</td>
                {amounts.confirmed ? <>
                  <td className="freight-fx-column"><strong className="shipping-cost-value">{formatCurrency(amounts.shippingUsd, 'USD')}</strong><small>{route.method} · {freight.destination}</small>{!route.costBreakdown && <small>Comisiones incluidas si aplican · detalle por actualizar</small>}</td>
                  <td>{route.costBreakdown ? formatCurrency(amounts.feesUsd, 'USD') : 'Incluidas · sin desglose'}</td>
                  <td>{formatCurrency(amounts.totalUsd, 'USD')}</td><td>{amounts.totalMxn !== null ? formatCurrency(amounts.totalMxn, 'MXN') : 'Tipo de cambio por confirmar'}</td>
                  <td>{route.minDeliveryDays > 0 && route.maxDeliveryDays >= route.minDeliveryDays ? `${route.minDeliveryDays}–${route.maxDeliveryDays}` : 'Por confirmar'}</td>
                  <td className={margin?.profit < 0 ? 'danger-text' : ''}>{margin ? <>{formatPercent(margin.marginRate)}<small>{formatCurrency(margin.profit, margin.saleCurrency)}</small></> : 'Tipo de cambio por confirmar'}</td>
                </> : <td colSpan={6} className="danger-text">{row.error || 'Cotización o costo sin confirmar para este método'}</td>}
              </tr>;
            });
          })}
        </tbody></table> : <p className="freight-modal-empty">Las variantes y sus tarifas aparecerán aquí.</p>}
      </div>
      <footer className="freight-modal-footer">Costo de envío: cotización CJ en USD para cada SKU, destino y método seleccionado. Total = costo de la variante CJ + envío + comisiones CJ si aplican. Margen estimado con el precio de venta mostrado y las comisiones e impuestos configurados.</footer>
    </dialog>, document.body)}
  </div>;
}
