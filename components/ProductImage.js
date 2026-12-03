import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { productImageSources } from '@/lib/productImages.mjs';

function ImageDetail({ product, source, onError, onClose }) {
  const dialog = useRef(null);
  const viewport = useRef(null);
  const drag = useRef(null);
  const center = useRef(null);
  const titleId = useId();
  const helpId = useId();
  const [zoom, setZoom] = useState(1);
  const [size, setSize] = useState({ width: 1, height: 1 });
  const [bounds, setBounds] = useState({ width: 1, height: 1 });
  const [loadedSource, setLoadedSource] = useState('');
  const ready = loadedSource === source;
  const fit = Math.min(bounds.width / size.width, bounds.height / size.height);
  const width = Math.round(size.width * fit * zoom);
  const height = Math.round(size.height * fit * zoom);

  useEffect(() => {
    const element = dialog.current;
    const opener = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    element.showModal();
    document.body.style.overflow = 'hidden';
    const observer = new ResizeObserver(([entry]) => setBounds({ width: entry.contentRect.width, height: entry.contentRect.height }));
    observer.observe(viewport.current);
    return () => {
      observer.disconnect();
      element.close();
      document.body.style.overflow = previousOverflow;
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  useLayoutEffect(() => {
    const element = viewport.current;
    if (center.current) {
      element.scrollLeft = center.current.x * Math.max(width, element.clientWidth) - element.clientWidth / 2;
      element.scrollTop = center.current.y * Math.max(height, element.clientHeight) - element.clientHeight / 2;
      center.current = null;
    }
  }, [width, height]);

  const changeZoom = value => {
    const next = Math.max(1, Math.min(5, value));
    if (next === zoom) return;
    const element = viewport.current;
    center.current = { x: (element.scrollLeft + element.clientWidth / 2) / element.scrollWidth,
      y: (element.scrollTop + element.clientHeight / 2) / element.scrollHeight };
    setZoom(next);
  };
  const endDrag = event => {
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };

  return createPortal(<dialog ref={dialog} className="product-image-dialog" aria-labelledby={titleId} aria-describedby={helpId}
    onCancel={onClose} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <header className="product-image-head"><div><h2 id={titleId}>{product.name}</h2><p>SKU: {product.sku || 'Sin SKU'}</p></div>
      <button type="button" className="image-close" aria-label="Cerrar imagen" onClick={onClose}>×</button></header>
    <div className="product-image-toolbar" aria-label="Controles de imagen">
      <button type="button" onClick={() => changeZoom(zoom - 0.5)} disabled={!ready || zoom === 1} aria-label="Reducir imagen">−</button>
      <output aria-live="polite" aria-label="Nivel de zoom">{Math.round(zoom * 100)}%</output>
      <button type="button" onClick={() => changeZoom(zoom + 0.5)} disabled={!ready || zoom === 5} aria-label="Ampliar imagen">+</button>
      <button type="button" className="image-fit" onClick={() => changeZoom(1)} disabled={!ready || zoom === 1}>Ajustar a la pantalla</button>
    </div>
    <div className={`product-image-viewport${zoom > 1 ? ' is-zoomed' : ''}`} ref={viewport} tabIndex={0} role="region" aria-label="Detalle de la imagen"
      onDoubleClick={() => { if (ready) changeZoom(zoom === 1 ? 2 : 1); }}
      onKeyDown={event => {
        if (!ready) return;
        if (['+', '=', '-', '0'].includes(event.key)) {
          event.preventDefault();
          changeZoom(event.key === '0' ? 1 : zoom + (event.key === '-' ? -0.5 : 0.5));
        }
      }}
      onPointerDown={event => {
        if (zoom === 1 || !event.isPrimary || event.button !== 0) return;
        const element = event.currentTarget;
        drag.current = { x: event.clientX, y: event.clientY, left: element.scrollLeft, top: element.scrollTop };
        element.setPointerCapture(event.pointerId);
      }}
      onPointerMove={event => {
        if (!drag.current) return;
        event.currentTarget.scrollLeft = drag.current.left - (event.clientX - drag.current.x);
        event.currentTarget.scrollTop = drag.current.top - (event.clientY - drag.current.y);
      }} onPointerUp={endDrag} onPointerCancel={endDrag} onLostPointerCapture={() => { drag.current = null; }}>
      <div className="product-image-canvas" style={{ width: Math.max(width, bounds.width), height: Math.max(height, bounds.height) }}>
        {source ? <img key={source} src={source} alt={product.name} referrerPolicy="no-referrer" draggable={false}
          style={{ width, height, visibility: ready ? 'visible' : 'hidden' }} onLoad={event => {
            setSize({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight });
            setLoadedSource(source);
          }} onError={onError} /> : <p role="status">No se pudo cargar la foto.</p>}
        {source && !ready && <p className="product-image-loading" role="status">Cargando imagen…</p>}
      </div>
    </div>
    <footer id={helpId}>Usa + y − para ver los detalles. Con zoom, arrastra la foto o desliza para recorrerla. Doble clic para ampliar o ajustar.</footer>
  </dialog>, document.body);
}

function ProductPhoto({ product, sources }) {
  const [index, setIndex] = useState(0);
  const [loadedSource, setLoadedSource] = useState('');
  const [open, setOpen] = useState(false);
  const source = sources[index];
  const ready = source && loadedSource === source;
  const nextSource = () => setIndex(current => sources[current] === source ? current + 1 : current);
  return <>
    <button type="button" className="product-photo-button" disabled={!ready} aria-label={`Ver imagen de ${product.name}`} aria-haspopup="dialog" onClick={() => setOpen(true)}>
      {source && <img key={source} className="product-photo" src={source} alt={product.name || ''} loading="lazy" referrerPolicy="no-referrer"
        style={{ visibility: ready ? 'visible' : 'hidden' }} onLoad={() => setLoadedSource(source)} onError={nextSource} />}
      <span className="product-photo-caption">{ready ? 'Ver y ampliar' : source ? 'Cargando foto…' : 'Sin foto disponible'}</span>
    </button>
    {!source && <button type="button" className="product-photo-retry" onClick={() => { setIndex(0); setLoadedSource(''); }}>Reintentar foto</button>}
    {open && <ImageDetail product={product} source={source} onError={nextSource} onClose={() => setOpen(false)} />}
  </>;
}

export default function ProductImage({ product }) {
  const sources = productImageSources(product);
  return <div className="product-photo-container"><ProductPhoto key={`${product.id}:${sources.join('|')}`} product={product} sources={sources} /></div>;
}
