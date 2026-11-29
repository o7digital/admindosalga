import VariantFreight from '@/components/VariantFreight';
import { freightShippingTotal } from '@/lib/variantFreight.mjs';
import { productAudit, compareCataloguePriority, isPublishedCurrent, productRowClass, catalogueMetrics } from '@/lib/productAlerts.mjs';
import { needsWooListing, wooListingIdentity } from '@/lib/wooListing.mjs';
import { canRetainCatalogueRow, catalogueTabCounts, matchesCatalogueTab } from '@/lib/catalogueView.mjs';
import { useAdminSession } from '@/lib/adminSessionContext';
import { isSessionError, SESSION_EXPIRED_MESSAGE } from '@/lib/sessionFetch.mjs';
import { createCatalogueRefresher } from '@/lib/catalogueRefresh.mjs';
import { applyWooPricePublication, createCatalogueReadGuard, retainCatalogueRows } from '@/lib/catalogueEditing.mjs';
import { convertSourcePrice, normalizeWooPrice } from '@/lib/wooPricing.mjs';
import Head from 'next/head';
import CjPriceCell from '@/components/CjPriceCell';
import { RailwayPriceCell, CjCostCell, SalePriceCell } from '@/components/ProductPriceCells';
import CatalogSources from '@/components/CatalogSources';
import CataloguePagination from '@/components/CataloguePagination';
import { useEffect, useMemo, useRef, useState } from 'react';
import AccountMenu from '@/components/AccountMenu';
import { calculateProductMargin, formatCurrency, formatPercent } from '@/lib/margins';

const logoUrl = 'https://www.dosalga.store/logo-dosalga.png';
const cjBatchSize = 4;
const productsCacheKey = 'dosalga-admin-products-v2';
const productsPageSize = 50;
const viewLabels = { Overview: 'Resumen', Products: 'Productos', Orders: 'Pedidos', Shipping: 'Envíos', Margins: 'Márgenes',
  'CJ Connection': 'Conexión CJ', Sponsors: 'Patrocinadores', Socios: 'Socios', 'Reporting IA': 'Informes de IA',
  'Reporting & Analytics BI': 'Informes y análisis BI' };
const productStatusLabels = { review: 'Pendiente', approved: 'Validado', ordered: 'Pedido realizado', paused: 'Pausado', archived: 'Archivado' };

const blankProduct = {
  siteId: 'dosalga-usa',
  stores: ['dosalga-usa'],
  name: '',
  sku: '',
  cjSku: '',
  pid: '',
  brand: 'Dosalga',
  category: 'Activewear',
  imageUrl: '',
  productUrl: '',
  cjCost: 0,
  cjCostUsd: 0,
  cjCostCurrency: 'USD',
  cjOriginalCostUsd: 0,
  cjOriginalCostCurrency: 'USD',
  cjOriginalCostAt: null,
  salePrice: 0,
  saleCurrency: 'USD',
  sourcePrice: 0,
  sourceCurrency: 'USD',
  sourceManagedByAdmin: false,
  exchangeRate: 17.49,
  shippingIncluded: true,
  shippingCost: 0,
  shippingUsd: 0,
  shippingCurrency: 'USD',
  shippingConfirmed: false,
  shippingConfirmedAt: null,
  shippingOrigin: 'CJ · China',
  shippingDestination: 'USA',
  transportMethod: 'CJPacket',
  minDeliveryDays: 7,
  maxDeliveryDays: 14,
  stock: 0,
  status: 'review',
  cjProductUrl: '',
  notes: '',
};

const iconPaths = {
  grid: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  box: 'm4 7 8-4 8 4-8 4zM4 7v10l8 4 8-4V7M12 11v10',
  truck: 'M10 17h4V5H2v12h3m9-8h4l4 4v4h-3m-14 0a2 2 0 1 0 4 0 2 2 0 0 0-4 0Zm10 0a2 2 0 1 0 4 0 2 2 0 0 0-4 0Z',
  chart: 'M4 19V9m6 10V5m6 14v-7m4 7H2',
  refresh: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7',
  search: 'm21 21-4.4-4.4m2.4-5.1a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0Z',
  plus: 'M12 5v14M5 12h14',
  upload: 'M12 16V4m0 0L7 9m5-5 5 5M5 20h14',
  bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4',
  dots: 'M5 12h.01M12 12h.01M19 12h.01',
  chevron: 'm9 18 6-6-6-6',
  close: 'M18 6 6 18M6 6l12 12',
  card: 'M3 5h18v14H3zM3 10h18M7 15h4',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4M9 13a4 4 0 1 0 0-8 4 4 0 0 0 0 8m13 8v-2a4 4 0 0 0-3-3.87m-2-7.96a4 4 0 0 1 0 7.75',
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12m10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6',
  arrow: 'M5 12h14m-6-6 6 6-6 6',
};

function Icon({ name, size = 19 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={iconPaths[name] || ''} />
    </svg>
  );
}

function normalizeProduct(product) {
  product = normalizeWooPrice(product);
  const siteId = product.siteId || 'dosalga-mexico';
  return {
    ...blankProduct,
    ...product,
    siteId,
    stores: product.stores || [siteId],
    brand: product.brand || product.supplier || 'Dosalga',
    category: product.category || 'General',
    imageUrl: product.imageUrl || '',
    productUrl: product.productUrl || product.cjProductUrl || '',
    cjSku: product.cjSku || product.sku,
    cjCostUsd: Number(product.cjCostUsd ?? product.cjCost) || 0,
    cjOriginalCostUsd: Number(product.cjOriginalCostUsd) || 0,
    shippingUsd: Number(product.shippingUsd ?? product.shippingCost) || 0,
    exchangeRate: Number(product.exchangeRate) || 17.49,
    stock: Number(product.stock ?? product.quantityPlanned) || 0,
    saleCurrency: product.saleCurrency || (siteId === 'dosalga-usa' ? 'USD' : 'MXN'),
    sourceCurrency: product.sourceCurrency || product.saleCurrency || (siteId === 'dosalga-usa' ? 'USD' : 'MXN'),
    sourcePrice: Number(product.sourcePrice ?? product.salePrice) || 0,
    importedCurrency: product.importedCurrency || product.sourceCurrency || product.saleCurrency || (siteId === 'dosalga-usa' ? 'USD' : 'MXN'),
    cjCostCurrency: product.cjCostCurrency || product.saleCurrency || 'MXN',
    shippingCurrency: product.shippingCurrency || product.saleCurrency || 'MXN',
    shippingOrigin: product.shippingOrigin || 'CJ · China',
    shippingDestination: product.shippingDestination || (siteId === 'dosalga-usa' ? 'USA' : 'México'),
    transportMethod: product.transportMethod || 'CJPacket',
    minDeliveryDays: product.minDeliveryDays || 7,
    maxDeliveryDays: product.maxDeliveryDays || 14,
  };
}

function marketFor(product) {
  if (product.stores?.length > 1 || product.siteId === 'both') return 'Both';
  return product.siteId === 'dosalga-usa' ? 'USA' : 'México';
}

function ProductVisual({ product }) {
  const [source, setSource] = useState(product.imageUrl || '');
  const [fallbackAttempted, setFallbackAttempted] = useState(false);

  useEffect(() => {
    setSource(product.imageUrl || '');
    setFallbackAttempted(false);
  }, [product.id, product.imageUrl]);

  const useCjFallback = () => {
    const query = product.pid || product.cjSku || product.sku;
    if (!fallbackAttempted && query) {
      setFallbackAttempted(true);
      setSource(`/api/cj/image?productId=${encodeURIComponent(product.id)}&query=${encodeURIComponent(query)}`);
      return;
    }
    setSource('');
  };

  if (source) {
    return <img className="product-photo" src={source} alt={product.name || ''} onError={useCjFallback} loading="lazy" />;
  }
  const category = product.category || '';
  const key = ['Women', 'Activewear'].includes(category) ? 'set' : category === 'Accessories' ? 'bag' : category === 'Outerwear' ? 'jacket' : 'tee';
  return <div className={`product-visual ${key}`}><span /></div>;
}

const sponsorPlacements = [
  { name: 'Homepage Hero', format: 'Desktop + mobile', price: '$1,200', period: '/ 30 days', market: 'Both', reach: '84K', availability: '1 of 2 left', tone: 'coral' },
  { name: 'Discovery Spotlight', format: 'Category + search', price: '$750', period: '/ 30 days', market: 'USA', reach: '46K', availability: '3 of 6 left', tone: 'violet' },
  { name: 'Wellness Edit', format: 'Editorial placement', price: '$490', period: '/ feature', market: 'México', reach: '31K', availability: '2 of 4 left', tone: 'gold' },
];

const sponsorCampaigns = [
  { brand: 'ALMA', name: 'Alma Active', campaign: 'Move with intention', placement: 'Homepage Hero', market: 'Both', dates: 'Sep 08 — Oct 08', amount: '$2,040', payment: 'Paid', status: 'Scheduled', performance: '—', color: '#ef3f52' },
  { brand: 'NL', name: 'Nopal Lab', campaign: 'Daily wellness ritual', placement: 'Wellness Edit', market: 'México', dates: 'Sep 01 — Sep 30', amount: '$8,490 MXN', payment: 'Paid', status: 'Live', performance: '2.8% CTR', color: '#387c68' },
  { brand: 'CN', name: 'Casa Norte', campaign: 'Carry what matters', placement: 'Discovery Spotlight', market: 'USA', dates: 'Oct 01 — Oct 31', amount: '$750', payment: 'Pending', status: 'Creative review', performance: '—', color: '#23252b' },
];

const socioPartners = [
  { initials: 'AA', name: 'Alma Active', contact: 'Sofía Mendoza', market: 'Both', plan: 'Signature', rent: '$1,200 USD/mo', status: 'Active', billing: 'Paid', nextCharge: 'Oct 08', color: '#ef3f52' },
  { initials: 'NL', name: 'Nopal Lab', contact: 'Diego Chávez', market: 'México', plan: 'Growth', rent: '$8,490 MXN/mo', status: 'Active', billing: 'Paid', nextCharge: 'Sep 30', color: '#387c68' },
  { initials: 'CN', name: 'Casa Norte', contact: 'Maya Brooks', market: 'USA', plan: 'Launch', rent: '$750 USD/mo', status: 'Onboarding', billing: 'Checkout open', nextCharge: 'Oct 01', color: '#23252b' },
  { initials: 'MB', name: 'Marea Beauty', contact: 'Lucía Torres', market: 'Both', plan: 'Proposal', rent: '$1,680 USD/mo', status: 'Proposal', billing: 'Not started', nextCharge: '—', color: '#9c6b8d' },
];

function GrowthMetric({ label, value, detail, accent }) {
  return <article className={accent ? `growth-metric ${accent}` : 'growth-metric'}><span>{label}</span><strong>{value}</strong><small>{detail}</small></article>;
}

function MarketLabel({ market }) {
  if (market === 'Both') return <span className="growth-market"><span className="flag us" /><span className="flag mx" /> USA + México</span>;
  return <span className="growth-market"><span className={`flag ${market === 'USA' ? 'us' : 'mx'}`} /> {market}</span>;
}

function SponsorsDashboard({ market, notify }) {
  const campaigns = sponsorCampaigns.filter((campaign) => market === 'All' || campaign.market === market || campaign.market === 'Both');
  const placements = sponsorPlacements.filter((placement) => market === 'All' || placement.market === market || placement.market === 'Both');

  return (
    <section className="growth-dashboard">
      <div className="growth-disclaimer"><span>Concept preview</span> Sample data for Guillermo · Stripe checkout shown as proposed experience</div>
      <div className="growth-metrics">
        <GrowthMetric label="Sponsor revenue" value="$8,940" detail="USD equivalent · this month" accent="red" />
        <GrowthMetric label="Live campaigns" value={market === 'All' ? '6' : market === 'USA' ? '3' : '4'} detail="Across premium placements" />
        <GrowthMetric label="Inventory sold" value="72%" detail="9 of 12 premium slots" accent="green" />
        <GrowthMetric label="Awaiting payment" value="$2,750" detail="2 Stripe checkouts open" accent="dark" />
      </div>

      <div className="sponsor-hero">
        <div className="sponsor-hero-copy">
          <span className="hero-kicker">DOSALGA BRAND MEDIA</span>
          <h2>Turn attention into<br />sponsor revenue.</h2>
          <p>Sell premium visibility directly inside the Dosalga shopping journey—one proposal, two markets, measurable performance.</p>
          <div className="hero-actions"><button className="btn hero-primary" onClick={() => notify('Sponsor proposal preview opened')}><Icon name="plus" /> Build a proposal</button><button className="hero-link" onClick={() => notify('Media kit preview opened')}>View media kit <Icon name="arrow" size={15} /></button></div>
        </div>
        <div className="stripe-preview">
          <div className="stripe-top"><span className="stripe-word">stripe</span><span className="paid-check">✓</span></div>
          <span>Payment received</span>
          <strong>$1,200.00 USD</strong>
          <p>Alma Active · Homepage Hero</p>
          <div className="stripe-meta"><span>Mexico + USA</span><span>•••• 4242</span></div>
        </div>
      </div>

      <div className="growth-section-head"><div><span>Ad inventory</span><h2>Premium placements</h2></div><button onClick={() => notify('Placement inventory editor opened')}>Manage inventory <Icon name="arrow" size={14} /></button></div>
      <div className="placement-grid">
        {placements.map((placement) => <article className={`placement-card ${placement.tone || ''}`} key={placement.name}>
          <div className="placement-visual"><span>AD</span><div><i /><i /><i /></div><b>{placement.name}</b></div>
          <div className="placement-body"><div><span>{placement.format}</span><MarketLabel market={placement.market} /></div><h3>{placement.name}</h3><p><strong>{placement.price}</strong> {placement.period}</p><footer><span><Icon name="eye" size={14} /> {placement.reach} est. views</span><em>{placement.availability}</em></footer></div>
        </article>)}
      </div>

      <section className="growth-table-card">
        <div className="growth-section-head compact"><div><span>Campaign desk</span><h2>Bookings & creative approvals</h2></div><button onClick={() => notify('All sponsor campaigns opened')}>View all campaigns <Icon name="arrow" size={14} /></button></div>
        <div className="growth-table-wrap"><table className="growth-table"><thead><tr><th>Marca</th><th>Campaign</th><th>Market</th><th>Flight</th><th>Investment</th><th>Stripe</th><th>Estado</th><th>Performance</th></tr></thead><tbody>{campaigns.map((campaign) => <tr key={campaign.name}><td><div className="brand-cell"><span style={{ background: campaign.color }}>{campaign.brand}</span><strong>{campaign.name}</strong></div></td><td><strong>{campaign.campaign}</strong><small>{campaign.placement}</small></td><td><MarketLabel market={campaign.market} /></td><td>{campaign.dates}</td><td><strong>{campaign.amount}</strong></td><td><span className={`payment-pill ${(campaign.payment || '').toLowerCase()}`}>{campaign.payment === 'Paid' ? '✓ ' : ''}{campaign.payment || 'Pending'}</span></td><td><span className="campaign-status">{campaign.status}</span></td><td><strong>{campaign.performance}</strong></td></tr>)}</tbody></table></div>
      </section>
    </section>
  );
}

function SociosDashboard({ market, notify }) {
  const partners = socioPartners.filter((partner) => market === 'All' || partner.market === market || partner.market === 'Both');
  const featured = partners[0] || socioPartners[0];

  return (
    <section className="growth-dashboard">
      <div className="growth-disclaimer"><span>Concept preview</span> Sample partner accounts · CRM and campaign results proposed for Guillermo</div>
      <div className="growth-metrics">
        <GrowthMetric label="Monthly recurring revenue" value="$8.9K" detail="USD equivalent · Stripe subscriptions" accent="red" />
        <GrowthMetric label="Paying socios" value="8" detail="12 brand spaces contracted" />
        <GrowthMetric label="Occupancy" value="72%" detail="USA + México monthly spaces" accent="green" />
        <GrowthMetric label="Next 30 days" value="$6.8K" detail="Scheduled Stripe renewals" accent="dark" />
      </div>

      <div className="socios-layout">
        <section className="partner-directory">
          <div className="growth-section-head compact"><div><span>Monthly tenants</span><h2>Socios & subscriptions</h2></div><button onClick={() => notify('Partner filters opened')}>Filter <Icon name="chevron" size={13} /></button></div>
          <div className="partner-list">{partners.map((partner, index) => <button className={`partner-row ${index === 0 ? 'selected' : ''}`} key={partner.name} onClick={() => notify(`${partner.name} workspace opened`)}>
            <span className="partner-logo" style={{ background: partner.color }}>{partner.initials}</span><span className="partner-identity"><strong>{partner.name}</strong><small>{partner.contact} · {partner.plan}</small></span><MarketLabel market={partner.market} /><span className={`partner-status ${partner.status.toLowerCase()}`}>{partner.status}</span><span className="partner-budget"><strong>{partner.rent}</strong><small>{partner.billing} · next {partner.nextCharge}</small></span><Icon name="chevron" size={15} />
          </button>)}</div>
        </section>

        <aside className="partner-focus">
          <div className="focus-head"><span className="partner-logo large" style={{ background: featured.color }}>{featured.initials}</span><div><span>PARTNER SPOTLIGHT</span><h2>{featured.name}</h2><p>{featured.contact} · Brand lead</p></div><button onClick={() => notify('Socio workspace opened')}><Icon name="dots" /></button></div>
          <div className="focus-plan"><div><span>Signature monthly rental</span><strong>$1,200 USD / month · USA + México</strong></div><span className="partner-status active">Stripe active</span></div>
          <div className="focus-stats"><div><span>Impressions</span><strong>118.4K</strong><small>↑ 18.2%</small></div><div><span>Clicks</span><strong>3,420</strong><small>2.89% CTR</small></div><div><span>Attributed sales</span><strong>$6,840</strong><small>3.4× ROAS</small></div></div>
          <div className="subscription-summary"><div><span>Subscription</span><strong>Activo</strong></div><div><span>Last payment</span><strong>Sep 08 · Paid</strong></div><div><span>Next charge</span><strong>Oct 08 · $1,200</strong></div></div>
          <div className="onboarding"><div><span>Space readiness</span><strong>4 / 5 complete</strong></div><div className="onboarding-track"><i /></div><ul><li className="done">Monthly rental agreement signed</li><li className="done">Stripe subscription active</li><li className="done">Brand profile approved</li><li>Final homepage approval</li></ul></div>
          <button className="focus-action" onClick={() => notify('Stripe subscription opened')}>Manage Stripe subscription <Icon name="arrow" size={16} /></button>
        </aside>
      </div>

      <section className="partner-pipeline">
        <div className="growth-section-head compact"><div><span>Subscription pipeline</span><h2>From first contact to monthly tenant</h2></div><strong>$13,230 potential monthly revenue</strong></div>
        <div className="pipeline-stages">{[
          ['New lead', '5', '$4.2K/mo'], ['Rental proposal', '3', '$5.1K/mo'], ['Stripe checkout', '2', '$2.4K/mo'], ['Space active', '8', '$8.9K MRR'], ['Next renewal', '4', '$6.8K'],
        ].map(([label, count, amount], index) => <div key={label}><span>{String(index + 1).padStart(2, '0')}</span><p>{label}</p><strong>{count}</strong><small>{amount}</small></div>)}</div>
      </section>
    </section>
  );
}

export default function ProductControl({ user }) {
  const { request: apiFetch } = useAdminSession();
  const [storedProducts, setStoredProducts] = useState([]);
  const catalogueReadGuard = useRef(null);
  if (!catalogueReadGuard.current) catalogueReadGuard.current = createCatalogueReadGuard();
  const setProducts = update => {
    catalogueReadGuard.current.changed();
    setStoredProducts(update);
  };
  const [retainedCatalogue, setRetainedCatalogue] = useState(null);
  const [productsLoading, setProductsLoading] = useState(true);
  const [productPage, setProductPage] = useState(1);
  const productsRequest = useRef(null);
  const catalogRefresher = useRef(null);
  const [orders, setOrders] = useState([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [activeView, setActiveView] = useState('Products');
  const [market, setMarket] = useState('All');
  const [productTab, setProductTab] = useState('all');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All categories');
  const [shippingFilter, setShippingFilter] = useState('All shipping');
  const [marginFilter, setMarginFilter] = useState('All margins');
  const [fx, setFx] = useState(null);
  const products = useMemo(() => fx?.rate && !fx.stale ? storedProducts.map(product => ({
    ...product, storedExchangeRate: product.exchangeRate, exchangeRate: fx.rate,
    fxRateDate: fx.date, fxSource: fx.source,
  })) : storedProducts, [storedProducts, fx]);
  const productAudits = useMemo(() => new Map(products.map(product => [product, productAudit(product)])), [products]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState(blankProduct);
  const [syncing, setSyncing] = useState(false);
  const [syncProgress, setSyncProgress] = useState({ done: 0, total: 0 });
  const [cjConnection, setCjConnection] = useState({ configured: false, connected: false, mode: 'checking' });
  const [importingWp, setImportingWp] = useState(false);
  const [wpSyncStatus, setWpSyncStatus] = useState(null);
  const [automaticSources, setAutomaticSources] = useState([]);
  const [syncingCatalog, setSyncingCatalog] = useState(false);
  const [oliviaLoading, setOliviaLoading] = useState(false);
  const [oliviaReport, setOliviaReport] = useState(null);
  const [toast, setToast] = useState('');
  const [error, setActionError] = useState('');
  const setError = message => setActionError(message === SESSION_EXPIRED_MESSAGE ? '' : message);
  const [competitorEditor, setCompetitorEditor] = useState(null);
  const [savingCompetitor, setSavingCompetitor] = useState(false);
  const [blockingProductId, setBlockingProductId] = useState('');
  const [pricingRulesOpen, setPricingRulesOpen] = useState(false);
  const [pricingRules, setPricingRules] = useState([]);
  const [pricingRulesLoading, setPricingRulesLoading] = useState(false);
  const [savingPricingRule, setSavingPricingRule] = useState(false);
  const [repairingCaps, setRepairingCaps] = useState(false);
  const [pricingRuleDraft, setPricingRuleDraft] = useState({
    storeCode: 'MX', categorySlug: 'caps', sourceCurrency: 'MXN', displayCurrency: 'MXN',
    priceMode: 'native', exchangeRate: 1, active: true, notes: '',
  });
  const editorName = () => user.email;

  const persistProducts = (nextProducts) => {
    try {
      window.localStorage.setItem(productsCacheKey, JSON.stringify({
        savedAt: new Date().toISOString(),
        products: nextProducts,
      }));
    } catch {
      // The current session remains usable if browser storage is unavailable.
    }
  };

  const loadProducts = () => {
    if (productsRequest.current) return productsRequest.current;
    productsRequest.current = fetchProducts().finally(() => {
      productsRequest.current = null;
      setProductsLoading(false);
    });
    return productsRequest.current;
  };

  const fetchProducts = () => catalogueReadGuard.current.read(async () => {
    const response = await apiFetch(`/api/products?fresh=${Date.now()}`, { cache: 'no-store' });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || 'No se pudieron cargar los productos.');
    let nextProducts = Array.isArray(result.products) ? result.products : [];
    if (result.source !== 'postgresql') {
      try {
        const cached = JSON.parse(window.localStorage.getItem(productsCacheKey) || 'null');
        if (Array.isArray(cached?.products)) nextProducts = cached.products;
      } catch {
        // PostgreSQL is authoritative; local storage is only a JSON-dev fallback.
      }
    }
    return nextProducts.map(normalizeProduct);
  }, setStoredProducts);

  const refreshCatalog = () => {
    if (!catalogRefresher.current) {
      catalogRefresher.current = createCatalogueRefresher({
        loadProducts,
        importProducts: async () => {
          const response = await apiFetch('/api/wp/intake', { method: 'POST' });
          const result = await response.json();
          if (!response.ok) throw new Error(result.message || 'No se pudieron importar los productos nuevos.');
          return result;
        },
        loadStatus: () => loadWpSyncStatus().catch(() => {}),
      });
    }
    return catalogRefresher.current();
  };

  const loadCjConnection = async () => {
    const response = await apiFetch('/api/cj/status', { cache: 'no-store' });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || 'No se pudo verificar la conexión CJ.');
    setCjConnection(result);
    return result;
  };

  const loadWpSyncStatus = async () => {
    const response = await apiFetch('/api/wp/status', { cache: 'no-store' });
    const result = await response.json();
    if (response.ok) {
      setWpSyncStatus(result.sync);
      setAutomaticSources(result.automatic || []);
    }
    return result;
  };

  const synchronizeNow = async () => {
    setSyncingCatalog(true);
    setError('');
    try {
      const response = await apiFetch('/api/catalog/sync', { method: 'POST' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Sincronización no disponible.');
      await refreshCatalog();
      notify(result.skipped ? 'Ya hay una sincronización en curso.' : 'Sincronización terminada · revisa el estado de cada origen.');
    } catch (failure) { setError(failure.message); }
    finally { setSyncingCatalog(false); }
  };

  useEffect(() => {
    refreshCatalog().catch((loadError) => setError(loadError.message || 'No se pudieron cargar los productos.'));
    loadCjConnection().catch((loadError) => {
      if (isSessionError(loadError)) return;
      setCjConnection({ configured: true, connected: false, mode: 'error', message: loadError.message });
    });
    loadWpSyncStatus().catch(() => {});
  }, []);

  useEffect(() => {
    const refreshFromRailway = () => {
      if (document.visibilityState === 'visible') {
        refreshCatalog().catch((loadError) => setError(loadError.message || 'No se pudieron actualizar los productos.'));
      }
    };
    const interval = window.setInterval(refreshFromRailway, 30000);
    window.addEventListener('focus', refreshFromRailway);
    document.addEventListener('visibilitychange', refreshFromRailway);
    window.addEventListener('dosalga-session-restored', refreshFromRailway);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', refreshFromRailway);
      document.removeEventListener('visibilitychange', refreshFromRailway);
      window.removeEventListener('dosalga-session-restored', refreshFromRailway);
    };
  }, []);

  useEffect(() => {
    let active = true;
    const refreshOfficialRate = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const response = await apiFetch('/api/exchange-rate', { cache: 'no-store' });
        const result = await response.json();
        if (!response.ok || !(result.rate > 0)) throw new Error(result.message || 'DOF no disponible');
        if (active) setFx(result);
      } catch {
        if (active) setFx(current => current?.rate ? { ...current, stale: true } : { stale: true });
      }
    };
    refreshOfficialRate();
    const interval = window.setInterval(refreshOfficialRate, 60 * 60 * 1000);
    window.addEventListener('focus', refreshOfficialRate);
    document.addEventListener('visibilitychange', refreshOfficialRate);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener('focus', refreshOfficialRate);
      document.removeEventListener('visibilitychange', refreshOfficialRate);
    };
  }, []);

  const loadOrders = async () => {
    setOrdersLoading(true);
    setError('');
    try {
      const response = await apiFetch('/api/orders', { cache: 'no-store' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'No se pudieron cargar los pedidos WooCommerce.');
      setOrders(result.orders || []);
      if (result.errors?.length) notify(`Pedidos cargados con advertencias · ${result.errors.join(' · ')}`);
    } catch (loadError) {
      setError(loadError.message);
    } finally {
      setOrdersLoading(false);
    }
  };

  useEffect(() => {
    if (activeView === 'Orders') loadOrders();
  }, [activeView]);

  const categories = useMemo(() => ['All categories', ...new Set(products.map((product) => product.category).filter(Boolean))], [products]);

  const catalogFiltered = useMemo(() => products.filter((product) => {
    if (product.archived) return false;
    const productMarket = marketFor(product);
    const margin = calculateProductMargin(product).marginRate;
    const q = query.trim().toLowerCase();
    const marketMatch = market === 'All' || productMarket === market || productMarket === 'Both';
    const categoryMatch = category === 'All categories' || product.category === category;
    const shippingMatch = shippingFilter === 'All shipping' || (shippingFilter === 'Included' ? product.shippingIncluded : !product.shippingIncluded);
    const marginMatch = marginFilter === 'All margins' || (marginFilter === 'Under 35%' ? margin < 0.35 : margin >= 0.35);
    const searchMatch = !q || `${product.name} ${product.brand} ${product.category} ${product.sku} ${product.cjSku} ${product.pid} ${(product.variations || []).map((variation) => `${variation.name || ''} ${variation.sku || ''}`).join(' ')}`.toLowerCase().includes(q);
    return marketMatch && categoryMatch && shippingMatch && marginMatch && searchMatch;
  }).sort((a, b) => compareCataloguePriority(a, b, productAudits.get(a), productAudits.get(b))), [category, marginFilter, market, products, productAudits, query, shippingFilter]);

  const catalogueScope = JSON.stringify([market, productTab, query, category, shippingFilter, marginFilter]);
  const retainedIds = retainedCatalogue?.scope === catalogueScope ? retainedCatalogue.ids : null;
  const tabCounts = useMemo(() => catalogueTabCounts(catalogFiltered), [catalogFiltered]);
  const filtered = useMemo(() => retainCatalogueRows(products,
    catalogFiltered.filter(product => matchesCatalogueTab(product, productTab)), retainedIds || [],
    product => canRetainCatalogueRow(product, productTab)), [catalogFiltered, productTab, products, retainedIds]);

  const retainWorkingCatalogue = () => setRetainedCatalogue(current => current?.scope === catalogueScope
    ? current : { scope: catalogueScope, ids: filtered.map(product => product.id) });

  useEffect(() => { setRetainedCatalogue(null); }, [catalogueScope]);

  useEffect(() => { setProductPage(1); }, [market, productTab, query, category, shippingFilter, marginFilter]);

  const selectProductTab = (tab) => {
    setProductTab(tab);
    setQuery('');
    setCategory('All categories');
    setShippingFilter('All shipping');
    setMarginFilter('All margins');
  };


  const metrics = useMemo(() => {
    return { ...catalogueMetrics(catalogFiltered), attention: tabCounts.review };
  }, [catalogFiltered, tabCounts]);

  const routeSummary = useMemo(() => {
    const routes = new Map();
    filtered.forEach((product) => {
      const key = `${product.shippingOrigin}|${product.shippingDestination}|${product.transportMethod}`;
      const current = routes.get(key) || {
        origin: product.shippingOrigin,
        destination: product.shippingDestination,
        method: product.transportMethod,
        products: 0,
        cost: 0,
        minDays: product.minDeliveryDays,
        maxDays: product.maxDeliveryDays,
        alerts: 0,
      };
      current.products += 1;
      current.cost += Number(product.shippingUsd) || 0;
      current.minDays = Math.min(current.minDays, product.minDeliveryDays || current.minDays);
      current.maxDays = Math.max(current.maxDays, product.maxDeliveryDays || current.maxDays);
      current.alerts += Number(product.shippingUsd) > 12 || Number(product.maxDeliveryDays) > 18 ? 1 : 0;
      routes.set(key, current);
    });
    return [...routes.values()].map((route) => ({ ...route, averageCost: route.products ? route.cost / route.products : 0 }));
  }, [filtered]);

  const marginSummary = useMemo(() => {
    const enriched = filtered
      .map((product) => ({ product, margin: calculateProductMargin(product) }))
      .sort((a, b) => a.margin.marginRate - b.margin.marginRate);
    return {
      low: enriched.filter((item) => item.margin.marginRate < 0.25),
      negative: enriched.filter((item) => item.margin.profit < 0),
      best: [...enriched].reverse().slice(0, 5),
    };
  }, [filtered]);

  const cjSummary = useMemo(() => {
    const linked = filtered.filter((product) => product.pid || product.cjSku).length;
    const synced = filtered.filter((product) => product.lastCjSyncAt).length;
    const changes = filtered.reduce((sum, product) => sum + (product.cjChangeReport?.length || 0), 0);
    return { linked, synced, changes, unlinked: filtered.length - linked };
  }, [filtered]);

  const visibleOrders = useMemo(() => orders.filter((order) => (
    market === 'All' || (market === 'México' ? order.market === 'MX' : order.market === 'US')
  )), [market, orders]);

  const orderSummary = useMemo(() => ({
    revenueMx: visibleOrders.filter((order) => order.currency === 'MXN' && order.recognizedRevenue).reduce((sum, order) => sum + order.total, 0),
    revenueUs: visibleOrders.filter((order) => order.currency === 'USD' && order.recognizedRevenue).reduce((sum, order) => sum + order.total, 0),
    profitMx: visibleOrders.filter((order) => order.currency === 'MXN' && order.recognizedRevenue && order.estimatedProfit !== null).reduce((sum, order) => sum + order.estimatedProfit, 0),
    profitUs: visibleOrders.filter((order) => order.currency === 'USD' && order.recognizedRevenue && order.estimatedProfit !== null).reduce((sum, order) => sum + order.estimatedProfit, 0),
    unmatched: visibleOrders.reduce((sum, order) => sum + order.unmatchedItems, 0),
  }), [visibleOrders]);

  const productPageCount = Math.max(1, Math.ceil(filtered.length / productsPageSize));
  const currentProductPage = Math.min(productPage, productPageCount);
  const pageProducts = filtered.slice((currentProductPage - 1) * productsPageSize, currentProductPage * productsPageSize);
  const paginationProps = { page: currentProductPage, pageCount: productPageCount, total: filtered.length,
    pageSize: productsPageSize, onPage: setProductPage };
  const currentMargin = calculateProductMargin(editingProduct);
  const cjStatusLabel = cjConnection.mode === 'checking'
    ? 'Verificando'
    : cjConnection.connected ? 'Conectado' : cjConnection.configured ? 'Error' : 'Configurar';
  const syncButtonLabel = syncing
    ? `Sincronizando ${syncProgress.done}/${syncProgress.total}`
    : 'Sincronizar CJ';

  const notify = (message) => {
    setToast(message);
    setTimeout(() => setToast(''), 3500);
  };

  const openPricingRules = async () => {
    setPricingRulesOpen(true);
    setPricingRulesLoading(true);
    setError('');
    try {
      const response = await apiFetch('/api/pricing-rules', { cache: 'no-store' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'No se pudieron cargar las reglas de precios.');
      setPricingRules(result.rules || []);
      const current = (result.rules || []).find((rule) => rule.storeCode === 'MX' && rule.categorySlug === 'caps');
      if (current) setPricingRuleDraft(current);
    } catch (loadError) {
      setError(loadError.message || 'No se pudieron cargar las reglas de precios.');
    } finally {
      setPricingRulesLoading(false);
    }
  };

  const savePricingRule = async (event) => {
    event.preventDefault();
    setSavingPricingRule(true);
    setError('');
    try {
      const response = await apiFetch('/api/pricing-rules', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(pricingRuleDraft),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'No se pudo guardar la regla de precios.');
      setPricingRules((current) => [...current.filter((rule) => !(rule.storeCode === result.rule.storeCode && rule.categorySlug === result.rule.categorySlug)), result.rule]);
      setPricingRuleDraft(result.rule);
      notify(`Regla guardada · ${result.rule.storeCode} · ${result.rule.categorySlug}`);
    } catch (saveError) {
      setError(saveError.message || 'No se pudo guardar la regla de precios.');
    } finally {
      setSavingPricingRule(false);
    }
  };

  const repairCapsInWordPress = async () => {
    if (!window.confirm('¿Corregir la moneda de toda la categoría CAPS en WooCommerce MX? Los importes originales se conservarán.')) return;
    setRepairingCaps(true);
    setError('');
    try {
      const response = await apiFetch('/api/woocommerce/repair-category-currency', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ market: 'MX', categorySlug: 'caps' }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'No se pudo corregir la categoría en WooCommerce.');
      notify(result.message || `CAPS corregida · ${result.repairedCount} productos`);
    } catch (repairError) {
      setError(repairError.message || 'No se pudo corregir la categoría en WooCommerce.');
    } finally {
      setRepairingCaps(false);
    }
  };

  const updateField = (field, value) => setEditingProduct((current) => ({ ...current, [field]: value }));

  const openNewProduct = () => {
    setEditingProduct({ ...blankProduct });
    setModalOpen(true);
  };

  const openEditProduct = (product) => {
    setEditingProduct(normalizeProduct(product));
    setModalOpen(true);
  };

  const openCompetitorEditor = (product, competitorName) => {
    const current = product.competitors?.[competitorName.toLowerCase()] || {};
    setCompetitorEditor({
      product,
      competitorName,
      price: current.price ?? '',
      shippingCost: current.shippingCost ?? 0,
      shippingIncluded: current.shippingIncluded ?? true,
      url: current.url || '',
    });
  };

  const saveCompetitor = async (event) => {
    event.preventDefault();
    setSavingCompetitor(true);
    setError('');
    try {
      const response = await apiFetch('/api/competitors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId: competitorEditor.product.id,
          competitorName: competitorEditor.competitorName,
          price: Number(competitorEditor.price),
          shippingCost: Number(competitorEditor.shippingCost || 0),
          shippingIncluded: competitorEditor.shippingIncluded,
          url: competitorEditor.url,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'No se pudo guardar el precio de la competencia.');
      setCompetitorEditor(null);
      await loadProducts();
      notify(`${competitorEditor.competitorName} precio guardado para ${marketFor(competitorEditor.product)}`);
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setSavingCompetitor(false);
    }
  };

  const savePriceProposal = (productId, proposal) => {
    setProducts((current) => {
      const next = current.map((product) => product.id === productId ? { ...product, cjPriceProposal: proposal } : product);
      persistProducts(next);
      return next;
    });
    notify('Borrador de precio guardado · todavía no publicado en WooCommerce');
  };

  const confirmWooPricePublication = (productId, publication) => {
    setProducts((current) => current.map((product) => product.id === productId
      ? applyWooPricePublication(product, publication) : product));
    notify(publication.pendingSourceChanges
      ? 'Precio publicado · nuevos datos de origen por revisar'
      : 'Venta validada · producto movido a la lista verde « Validados »');
  };

  const saveProduct = async (event) => {
    event.preventDefault();
    setError('');
    const response = await apiFetch('/api/products', {
      method: editingProduct.id ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...editingProduct, editor: editorName() }),
    });
    if (!response.ok) {
      const result = await response.json();
      setError(result.message || 'No se pudo guardar.');
      return;
    }
    setModalOpen(false);
    await loadProducts();
    notify(editingProduct.id ? 'Producto actualizado' : 'Producto creado');
  };

  const archiveProduct = async (product) => {
    const response = await apiFetch(`/api/products?id=${encodeURIComponent(product.id)}`, { method: 'DELETE' });
    if (!response.ok) {
      const result = await response.json();
      setError(result.message || 'No se pudo archivar el producto.');
      return;
    }
    await loadProducts();
    notify('Producto archivado');
  };

  const blockProductSale = async (product) => {
    setError('');
    setBlockingProductId(product.id);
    try {
      const response = await apiFetch('/api/woocommerce/block-sale', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId: product.id }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'No se pudo bloquear el producto.');
      await loadProducts();
      notify('Venta bloqueada · producto oculto en WooCommerce');
    } catch (blockError) {
      setError(blockError.message || 'No se pudo bloquear el producto.');
    } finally {
      setBlockingProductId('');
    }
  };

  const importCj = async () => {
    const response = await apiFetch('/api/cj/products', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: editingProduct.cjProductUrl || editingProduct.pid || editingProduct.cjSku, destination: editingProduct.shippingDestination }),
    });
    const result = await response.json();
    if (!response.ok) {
      setError(result.message || 'No se pudo importar desde CJ.');
      return;
    }
    const route = result.product.selectedRoute || {};
    setEditingProduct((current) => ({
      ...current,
      name: current.name || result.product.name,
      brand: result.product.brand,
      category: result.product.category,
      imageUrl: current.imageUrl || result.product.imageUrl,
      sku: current.sku || result.product.cjSku,
      cjSku: result.product.cjSku,
      pid: result.product.pid,
      cjCost: result.product.cjCost,
      cjCostUsd: result.product.cjCost,
      cjCostCurrency: result.product.currency,
      shippingCost: freightShippingTotal(route) || 0,
      shippingUsd: freightShippingTotal(route) || 0,
      shippingCurrency: result.product.currency,
      shippingConfirmed: route.shippingCost !== undefined,
      shippingConfirmedAt: route.shippingCost !== undefined ? new Date().toISOString() : current.shippingConfirmedAt,
      shippingOrigin: route.origin || current.shippingOrigin,
      shippingDestination: route.destination || current.shippingDestination,
      transportMethod: route.method || current.transportMethod,
      minDeliveryDays: route.minDeliveryDays || current.minDeliveryDays,
      maxDeliveryDays: route.maxDeliveryDays || current.maxDeliveryDays,
      stock: result.product.stock,
    }));
    notify(result.mode === 'demo' ? 'Producto de demostración CJ importado' : 'Producto CJ importado');
  };

  const syncCj = async () => {
    setSyncing(true);
    setError('');
    setSyncProgress({ done: 0, total: 0 });

    try {
      const connection = await loadCjConnection();
      if (!connection.connected) {
        throw new Error(connection.message || 'La clave API de CJ no está configurada en este administrador.');
      }

      const targets = products.filter((product) => (
        !product.archived && (product.pid || product.cjSku || product.sku || product.cjProductUrl)
      ));
      let workingProducts = [...products];
      let changeCount = 0;
      let errorCount = 0;
      setSyncProgress({ done: 0, total: targets.length });

      for (let offset = 0; offset < targets.length; offset += cjBatchSize) {
        const batch = targets.slice(offset, offset + cjBatchSize);
        const response = await apiFetch('/api/cj/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            products: batch,
            includeFreight: batch.some((product) => !product.shippingConfirmed && !(Number(product.shippingUsd) > 0)),
          }),
        });
        const result = await response.json();

        if (!response.ok) {
          throw new Error(result.message || 'No se pudo sincronizar CJ.');
        }

        const updates = new Map((result.products || []).map((product) => [product.id, normalizeProduct(product)]));
        workingProducts = workingProducts.map((product) => updates.get(product.id) || product);
        changeCount += (result.reports || []).reduce((sum, report) => sum + (report.changes?.length || 0), 0);
        errorCount += (result.reports || []).filter((report) => report.error).length;
        setProducts(workingProducts);
        setSyncProgress({ done: Math.min(offset + batch.length, targets.length), total: targets.length });
      }

      persistProducts(workingProducts);
      notify(`Sincronización CJ terminada · ${changeCount} cambios${errorCount ? ` · ${errorCount} errores` : ''}`);
    } catch (syncError) {
      setError(syncError.message || 'No se pudo sincronizar CJ.');
    } finally {
      setSyncing(false);
    }
  };

  const importWordPress = async () => {
    setImportingWp(true);
    setError('');
    try {
      const response = await apiFetch('/api/wp/import', { method: 'POST' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'No se pudo importar desde WordPress.');
      const importedProducts = (result.products || []).map(normalizeProduct);
      setProducts(importedProducts);
      persistProducts(importedProducts);
      if (result.persisted) await loadProducts();
      await loadWpSyncStatus();
      const summary = (result.reports || []).map((report) => `${report.name}: ${report.count}`).join(' · ');
      notify(`Importación WordPress terminada · ${summary}`);
    } catch (importError) {
      setError(importError.message || 'No se pudo importar desde WordPress.');
      await loadWpSyncStatus().catch(() => {});
    } finally {
      setImportingWp(false);
    }
  };

  const exportCsv = () => {
    const rows = [
      ['Product', 'Product URL', 'Image', 'SKU Dosalga', 'SKU/PID CJ', 'Brand', 'Category', 'Store', 'Currency', 'CJ current cost USD', 'CJ original cost USD', 'CJ original cost date', 'Sale price', 'Shipping included', 'Shipping USD', 'Exchange rate', 'Origin', 'Destination', 'Method', 'ETA min', 'ETA max', 'Stock', 'Status', 'Net margin', 'Margin percent', 'Last CJ sync', 'CJ proposed price', 'CJ proposal currency', 'CJ proposal shipping included', 'CJ proposal ETA min', 'CJ proposal ETA max', 'CJ proposal status'],
      ...filtered.map((product) => {
        const margin = calculateProductMargin(product);
        return [product.name, product.productUrl, product.imageUrl, product.sku, product.cjSku || product.pid, product.brand, product.category, marketFor(product), margin.saleCurrency, product.cjCostUsd, product.cjOriginalCostUsd, product.cjOriginalCostAt || '', product.salePrice, product.shippingIncluded ? 'yes' : 'no', product.shippingUsd, product.exchangeRate, product.shippingOrigin, product.shippingDestination, product.transportMethod, product.minDeliveryDays, product.maxDeliveryDays, product.stock, product.status, margin.profit.toFixed(2), formatPercent(margin.marginRate), product.lastCjSyncAt || '', product.cjPriceProposal?.price ?? '', product.cjPriceProposal?.currency || '', product.cjPriceProposal ? (product.cjPriceProposal.shippingIncluded ? 'yes' : 'no') : '', product.cjPriceProposal?.minDeliveryDays ?? '', product.cjPriceProposal?.maxDeliveryDays ?? '', product.cjPriceProposal ? 'Draft - not published' : ''];
      }),
    ];
    const csv = rows.map((row) => row.map((cell) => `"${String(cell ?? '').replaceAll('"', '""')}"`).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'dosalga-products.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const runOliviaOne = async () => {
    setOliviaLoading(true);
    setError('');
    try {
      const response = await apiFetch('/api/ai/olivia-one', { method: 'POST' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'No se pudo realizar el análisis de Olivia One.');
      setOliviaReport(result);
      notify(`Análisis de Olivia One listo · ${result.mode}`);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setOliviaLoading(false);
    }
  };

  const isGrowthWorkspace = activeView === 'Sponsors' || activeView === 'Socios';
  const viewPresentation = activeView === 'Sponsors'
    ? { title: 'Sponsor revenue', eyebrow: 'DOSALGA MEDIA', subtitle: 'Sell premium brand visibility across Dosalga USA and México—with campaign inventory, creative approval and Stripe payments in one place.' }
    : activeView === 'Socios'
      ? { title: 'Socios subscriptions', eyebrow: 'DOSALGA PARTNERS', subtitle: 'Manage brands renting a monthly space on Dosalga USA, México or both—with recurring Stripe billing, visibility and renewals.' }
      : { title: activeView === 'Products' ? 'Inventario de productos' : viewLabels[activeView] || activeView, eyebrow: 'DOSALGA COMMERCE', subtitle: 'Un catálogo. Dos mercados. Cada costo y margen bajo control.' };

  return (
    <>
      <Head>
        <title>Dosalga · Control de productos</title>
        <meta name="description" content="Administrador Dosalga de productos, costos CJdropshipping, inventario, envío y márgenes." />
      </Head>
      <main className="app-shell">
        <aside className="sidebar">
          <div className="brand-lockup"><img src={logoUrl} alt="Dosalga" /><span>Control de productos</span></div>
          <nav aria-label="Navegación principal">
            <p className="nav-label">Administración</p>
            {[
              ['Overview', 'grid'],
              ['Products', 'box'],
              ['Orders', 'card'],
              ['Shipping', 'truck'],
              ['Margins', 'chart'],
            ].map(([label, icon]) => (
              <button key={label} className={`nav-item ${activeView === label ? 'active' : ''}`} onClick={() => setActiveView(label)}>
                <Icon name={icon} /> {viewLabels[label] || label} {label === 'Products' && <span className="nav-count">{products.length}</span>}
              </button>
            ))}
            <p className="nav-label second">Conexiones</p>
            <button className={`nav-item cj ${activeView === 'CJ Connection' ? 'active' : ''}`} onClick={() => setActiveView('CJ Connection')}><span className="cj-mark">CJ</span> CJdropshipping {cjConnection.connected && <span className="connected-dot" />}</button>
            <p className="nav-label second">Crecimiento</p>
            {[
              ['Sponsors', 'grid'],
              ['Socios', 'box'],
              ['Reporting IA', 'chart'],
              ['Reporting & Analytics BI', 'chart'],
            ].map(([label, icon]) => (
              <button key={label} className={`nav-item ${activeView === label ? 'active' : ''}`} onClick={() => setActiveView(label)}>
                <Icon name={icon} /> {viewLabels[label] || label}
              </button>
            ))}
          </nav>
          <div className="sidebar-note"><div className="note-top"><span>Conexión CJ</span><span className={cjConnection.connected ? 'online' : ''}>● {cjStatusLabel}</span></div><strong>2 tiendas conectadas</strong><p>Tiendas MX + USA</p></div>
          <AccountMenu user={user} />
        </aside>

        <section className="workspace">
          <header className="topbar">
            <div className="market-switch" role="group" aria-label="Selección de tienda">
              {['All', 'USA', 'México'].map((item) => (
                <button key={item} onClick={() => setMarket(item)} className={market === item ? 'selected' : ''}>
                  {item !== 'All' && <span className={`flag ${item === 'USA' ? 'us' : 'mx'}`} />}
                  {item === 'All' ? 'Todas las tiendas' : `Dosalga ${item}`}
                </button>
              ))}
            </div>
            <div className="top-actions"><button className="icon-btn" aria-label="Notificaciones"><Icon name="bell" /><span className="alert-dot" /></button><button className="help-btn">?</button></div>
          </header>

          <div className="content">
            {error && <div className="error-banner" role="alert"><strong>No se pudo completar la acción</strong><span>{error}</span><button type="button" onClick={() => setError('')} aria-label="Cerrar el error">×</button></div>}
            <div className="title-row">
              <div><div className="eyebrow"><span /> {viewPresentation.eyebrow}</div><h1>{viewPresentation.title}</h1><p>{viewPresentation.subtitle}</p></div>
              {activeView === 'Sponsors' ? <div className="title-actions"><button className="btn secondary" onClick={() => notify('Stripe payments preview opened')}><Icon name="card" /> Stripe payments</button><button className="btn primary" onClick={() => notify('New campaign builder opened')}><Icon name="plus" /> New campaign</button></div>
                : activeView === 'Socios' ? <div className="title-actions"><button className="btn secondary" onClick={() => notify('Stripe subscriptions opened')}><Icon name="card" /> Subscriptions</button><button className="btn primary" onClick={() => notify('Socio rental created')}><Icon name="users" /> New rental</button></div>
                  : activeView === 'Orders' ? <div className="title-actions"><button className="btn primary" onClick={loadOrders} disabled={ordersLoading}><Icon name="refresh" /> {ordersLoading ? 'Cargando…' : 'Actualizar pedidos WooCommerce'}</button></div>
                    : <div className="title-actions"><button className="btn secondary" onClick={importWordPress} disabled={importingWp}><Icon name="upload" />{importingWp ? 'Importando…' : 'Importar WP'}</button><button className="btn secondary" onClick={openPricingRules}><Icon name="chart" /> Reglas de precios</button><button className="btn secondary" onClick={syncCj} disabled={syncing}><span className={syncing ? 'spin' : ''}><Icon name="refresh" /></span>{syncButtonLabel}</button><button className="btn primary" onClick={openNewProduct}><Icon name="plus" /> Agregar producto</button></div>}
            </div>

            {!isGrowthWorkspace && activeView !== 'Orders' && wpSyncStatus && <div className={`wp-sync-banner ${wpSyncStatus.status}`} role="status"><div><strong>WordPress → Railway</strong><span>{wpSyncStatus.status === 'complete' ? `${wpSyncStatus.importedCount} productos sincronizados` : wpSyncStatus.status === 'running' ? 'Sincronización en curso…' : `Error: ${wpSyncStatus.errorMessage || 'error desconocido'}`}</span><small>{new Date(wpSyncStatus.completedAt || wpSyncStatus.startedAt).toLocaleString('es-MX')}</small></div>{wpSyncStatus.status === 'failed' && <button type="button" onClick={importWordPress} disabled={importingWp}><Icon name="refresh" /> Reintentar</button>}</div>}
            {!isGrowthWorkspace && activeView !== 'Orders' && <>
              <div className="wp-sync-banner catalog-auto-status" role="status"><div><strong>Sincronización automática · MX + US · cada 10 minutos</strong>{automaticSources.map(source => <span key={source.source} className={['blocked', 'failed'].includes(source.status) ? 'danger-text' : ''}><b>{source.source}</b> · {source.status === 'complete' ? `${source.importedCount} altas, ${source.updatedCount} cambios` : source.status === 'blocked' ? 'Acceso API desactivado · es necesario reactivarlo en CJ' : source.status === 'failed' ? source.message : source.status === 'partial' ? `En curso · continuar en la página ${source.nextPage}` : 'Sincronización en curso'}{source.checkedAt && <small> · {new Date(source.checkedAt).toLocaleString('es-MX')}</small>}</span>)}</div><button type="button" onClick={synchronizeNow} disabled={syncingCatalog}>{syncingCatalog ? 'Sincronizando…' : 'Sincronizar ahora'}</button></div>
              <p className="catalog-flow-note">Los productos nuevos y los cambios de CJ / WooCommerce se importan al administrador MX y US. Primero agrega los productos CJ sin ficha a la tienda WooCommerce del mercado correspondiente. Revisa costos, variantes y envío; después publica el precio para obtener la validación verde. Se conservan los precios decididos, los bloqueos y los productos archivados.</p>
            </>}

            {!isGrowthWorkspace && activeView !== 'Orders' && <div className="metrics">
              <article><span>Productos del catálogo</span><div className="metric-line"><strong>{metrics.total}</strong></div><small>{metrics.wooListings} fichas WooCommerce · {metrics.drafts} borradores por agregar</small></article>
              <article><span>Margen promedio</span><div className="metric-line"><strong>{formatPercent(metrics.averageMargin)}</strong></div><small>{metrics.priced} productos con precio · después del envío incluido</small></article>
              <article><span>Envío incluido</span><div className="metric-line"><strong>{metrics.priced ? Math.round((metrics.included / metrics.priced) * 100) : 0}%</strong></div><small>{metrics.included} de {metrics.priced} productos con precio</small><div className="progress"><i style={{ width: `${metrics.priced ? (metrics.included / metrics.priced) * 100 : 0}%` }} /></div></article>
              <article className={`attention-card ${metrics.attention ? 'has-alerts' : ''}`} onClick={() => { setActiveView('Products'); selectProductTab('review'); }}><span>Requieren revisión</span><div className="metric-line"><strong>{metrics.attention}</strong><em>Revisar</em></div><small>Validaciones de precio pendientes</small></article>
            </div>}

            {activeView === 'Overview' && (
              <section className="insight-grid">
                <article><h2>Prioridades</h2>{filtered.filter((product) => product.stock <= 10 || calculateProductMargin(product).marginRate < 0.25).slice(0, 6).map((product) => <button key={product.id} className="insight-row" onClick={() => openEditProduct(product)}><span>{product.name}</span><strong>{product.stock <= 10 ? `${product.stock} stock` : formatPercent(calculateProductMargin(product).marginRate)}</strong></button>)}</article>
                <article><h2>Cobertura por tienda</h2>{['USA', 'México', 'Both'].map((store) => <div key={store} className="insight-row"><span>{store}</span><strong>{filtered.filter((product) => marketFor(product) === store).length}</strong></div>)}</article>
              </section>
            )}

            {activeView === 'Shipping' && (
              <section className="catalog-card compact-card">
                <div className="catalog-head"><div className="tabs"><button className="tab active">Rutas <span>{routeSummary.length}</span></button></div></div>
                <div className="table-wrap"><table><thead><tr><th>Ruta</th><th>Método</th><th>Productos</th><th>Envío promedio · USD</th><th>Plazo de entrega</th><th>Alertas</th></tr></thead><tbody>{routeSummary.map((route) => <tr key={`${route.origin}-${route.destination}-${route.method}`}><td><strong>{route.origin} a {route.destination}</strong></td><td>{route.method}</td><td>{route.products}</td><td>{formatCurrency(route.averageCost, 'USD')}</td><td>{route.minDays}-{route.maxDays} días</td><td className={route.alerts ? 'danger-text' : ''}>{route.alerts || 'Sin alertas'}</td></tr>)}</tbody></table></div>
              </section>
            )}

            {activeView === 'Margins' && (
              <section className="insight-grid">
                <article><h2>Margen bajo</h2>{marginSummary.low.slice(0, 8).map(({ product, margin }) => <button key={product.id} className="insight-row" onClick={() => openEditProduct(product)}><span>{product.name}</span><strong>{formatPercent(margin.marginRate)}</strong></button>)}</article>
                <article><h2>Mejor margen</h2>{marginSummary.best.map(({ product, margin }) => <button key={product.id} className="insight-row" onClick={() => openEditProduct(product)}><span>{product.name}</span><strong>{formatCurrency(margin.profit, margin.saleCurrency)}</strong></button>)}</article>
                <article><h2>Margen negativo</h2><div className="big-number">{marginSummary.negative.length}</div><p>Productos vendidos por debajo del costo total con los filtros actuales.</p></article>
              </section>
            )}

            {activeView === 'Orders' && (
              <section className="catalog-card compact-card">
                <div className="metrics">
                  <article><span>Pedidos WooCommerce</span><div className="metric-line"><strong>{visibleOrders.length}</strong></div><small>Pedidos recientes · {market}</small></article>
                  <article><span>Ingresos por clientes</span><div className="metric-line"><strong>{formatCurrency(orderSummary.revenueMx, 'MXN')}</strong></div><small>{formatCurrency(orderSummary.revenueUs, 'USD')} · totales WooCommerce</small></article>
                  <article><span>Ganancia estimada</span><div className="metric-line"><strong>{formatCurrency(orderSummary.profitMx, 'MXN')}</strong></div><small>{formatCurrency(orderSummary.profitUs, 'USD')} · después de los costos CJ</small></article>
                  <article className={orderSummary.unmatched ? 'attention-card' : ''}><span>Líneas sin vincular</span><div className="metric-line"><strong>{orderSummary.unmatched}</strong></div><small>El SKU debe coincidir con un producto del catálogo</small></article>
                </div>
                <div className="table-wrap"><table><thead><tr><th>Pedido WooCommerce</th><th>Tienda</th><th>Cliente</th><th>Estado</th><th>Artículos / vínculo CJ</th><th>Total</th><th>Costo CJ estimado</th><th>Ganancia / pérdida</th><th>Fecha</th></tr></thead><tbody>
                  {visibleOrders.map((order) => <tr key={order.id} className={(order.estimatedProfit !== null && order.estimatedProfit < 0) || order.unmatchedItems ? 'price-alert-row' : ''}><td><strong>#{order.wooOrderId}</strong></td><td><span className={`market-badge ${order.market === 'US' ? 'usa' : 'mexico'}`}><span className={`flag ${order.market === 'US' ? 'us' : 'mx'}`} />{order.market}</span></td><td>{order.customer}</td><td><strong>{order.status}</strong><small>{order.recognizedRevenue ? 'Ingresos pagados o activos' : 'No incluido en ingresos'}</small>{order.refund > 0 && <small>Reembolso {formatCurrency(order.refund, order.currency)}</small>}</td><td>{order.items.map((item) => <small key={item.id} className={item.linked ? 'included' : 'danger-text'}>{item.quantity}× {item.sku || item.name} · {item.linked ? `CJ ${item.cjSku}` : 'SKU sin vincular'}</small>)}</td><td><strong>{formatCurrency(order.total, order.currency)}</strong><small>Impuestos {formatCurrency(order.tax, order.currency)} · Envío {formatCurrency(order.shipping, order.currency)}</small></td><td><strong>{order.unmatchedItems ? 'Incompleto' : formatCurrency(order.estimatedCost, order.currency)}</strong></td><td><strong className={order.estimatedProfit !== null && order.estimatedProfit < 0 ? 'danger-text' : 'included'}>{order.estimatedProfit === null ? 'Desconocido' : formatCurrency(order.estimatedProfit, order.currency)}</strong><small>{order.unmatchedItems ? 'Vincula el SKU para calcular' : 'Estimado'}</small></td><td>{order.date ? new Date(order.date).toLocaleString('es-MX') : '—'}</td></tr>)}
                  {!visibleOrders.length && <tr><td colSpan={9} className="empty">{ordersLoading ? 'Cargando pedidos WooCommerce…' : 'No se encontraron pedidos WooCommerce.'}</td></tr>}
                </tbody></table></div>
              </section>
            )}

            {activeView === 'CJ Connection' && (
              <section className="insight-grid">
                <article><h2>Estado de conexión</h2><div className="big-number">{cjStatusLabel}</div><p>{cjConnection.connected ? 'La API CJ v2 está conectada. La sincronización actualiza costos e inventario; la importación también obtiene las rutas de envío.' : cjConnection.message || 'Configura CJ_API_KEY en el servidor para activar la sincronización.'}</p><button className="btn primary" onClick={syncCj} disabled={syncing || !cjConnection.connected}><Icon name="refresh" /> {syncButtonLabel}</button></article>
                <article><h2>Vinculación de productos</h2><div className="insight-row"><span>Vinculados a CJ</span><strong>{cjSummary.linked}</strong></div><div className="insight-row"><span>Sin vincular</span><strong>{cjSummary.unlinked}</strong></div><div className="insight-row"><span>Sincronizados al menos una vez</span><strong>{cjSummary.synced}</strong></div><div className="insight-row"><span>Cambios pendientes</span><strong>{cjSummary.changes}</strong></div></article>
              </section>
            )}

            {activeView === 'Sponsors' && (
              <SponsorsDashboard market={market} notify={notify} />
            )}

            {activeView === 'Socios' && (
              <SociosDashboard market={market} notify={notify} />
            )}

            {activeView === 'Reporting IA' && (
              <section className="mockup-board">
                <article className="mockup-panel wide"><h2>Olivia One</h2><p>Análisis del administrador Dosalga: productos, márgenes, envío, conexión CJ, patrocinadores, socios e informes.</p><button className="btn primary report-action" onClick={runOliviaOne} disabled={oliviaLoading}><Icon name="refresh" /> {oliviaLoading ? 'Analizando…' : 'Ejecutar Olivia One'}</button>{oliviaReport && <div className="ai-report"><p>{oliviaReport.mode === 'huggingface' ? 'Hugging Face · análisis con IA' : 'Auditoría por reglas · IA no disponible'} · {oliviaReport.source} · {oliviaReport.summary.totals.products} products</p>{oliviaReport.providerError && <p role="status">{oliviaReport.providerError}</p>}<strong>{oliviaReport.analysis.title}</strong><p>{oliviaReport.analysis.executiveSummary}</p>{oliviaReport.analysis.priorities?.map((item) => <div key={item} className="kanban-row"><span>{item}</span><em>Prioridad</em></div>)}</div>}</article>
                {oliviaReport && <article className="mockup-panel wide"><h2>Todas las anomalías · mayor prioridad primero ({oliviaReport.summary.anomalies.length})</h2><p>Importes comparados en USD. Una diferencia de moneda requiere revisión; no se convierte automáticamente.</p>{oliviaReport.summary.anomalies.map(item => <div className={`audit-item ${item.critical ? 'critical' : ''}`} key={item.id}><button onClick={() => { setActiveView('Products'); setMarket('All'); setCategory('All categories'); setShippingFilter('All shipping'); setMarginFilter('All margins'); setQuery(item.sku || item.name);  }}>{item.sku} · {item.name}</button><p>{item.siteId} · Store {formatCurrency(item.salePrice, item.currency)} ≈ {formatCurrency(item.saleUsd, 'USD')} · CJ {formatCurrency(item.costUsd, 'USD')}</p>{item.issues.map(issue => <p key={issue.code}><strong>{issue.message}</strong> — {issue.action}</p>)}</div>)}</article>}
                <article className="mockup-panel"><h2>Pendientes de IA</h2><div className="kanban-row"><span>Productos para anunciar</span><strong>{marginSummary.best.length}</strong><em>Listo</em></div><div className="kanban-row"><span>Alertas de margen bajo</span><strong>{marginSummary.low.length}</strong><em>Revisar</em></div><div className="kanban-row"><span>Riesgos de envío</span><strong>{routeSummary.reduce((sum, route) => sum + route.alerts, 0)}</strong><em>Pendiente</em></div></article>
                <article className="mockup-panel"><h2>Recomendaciones</h2>{oliviaReport ? oliviaReport.analysis.recommendations?.map((item) => <p key={item}>{item}</p>) : <p>Ejecuta Olivia One para obtener recomendaciones con los datos actuales del administrador.</p>}</article>
              </section>
            )}

            {activeView === 'Reporting & Analytics BI' && (
              <section className="mockup-board">
                <article className="mockup-panel wide"><h2>Centro de análisis BI</h2><div className="bi-metric-row"><div><span>Control de margen neto</span><strong>{formatPercent(metrics.averageMargin)}</strong></div><div><span>Productos analizados</span><strong>{metrics.total}</strong></div><div><span>Alertas de envío</span><strong>{routeSummary.reduce((sum, route) => sum + route.alerts, 0)}</strong></div></div><div className="bi-bars">{marginSummary.best.map(({ product, margin }) => <div key={product.id}><span>{product.name}</span><i style={{ width: `${Math.max(8, Math.min(100, margin.marginRate * 100))}%` }} /></div>)}</div></article>
                <article className="mockup-panel"><h2>Paneles</h2><div className="kanban-row"><span>Ventas por tienda</span><em>Previsto</em></div><div className="kanban-row"><span>Historial de márgenes</span><em>Previsto</em></div><div className="kanban-row"><span>Más vendidos</span><em>Previsto</em></div><div className="kanban-row"><span>Retorno de patrocinadores</span><em>Previsto</em></div></article>
                <article className="mockup-panel"><h2>Exportaciones</h2><p>Datos CSV y BI de productos, pedidos, márgenes, inventario, envío, patrocinadores y socios con PostgreSQL conectado.</p><button className="btn secondary report-action" onClick={exportCsv}><Icon name="upload" /> Exportar productos CSV</button></article>
              </section>
            )}

            {activeView === 'Products' && <section className="catalog-card">
              <div className="catalog-head"><div className="tabs" role="tablist" aria-label="Filtros por estado de producto">
                <button type="button" role="tab" aria-selected={productTab === 'all'} className={`tab ${productTab === 'all' ? 'active' : ''}`} onClick={() => selectProductTab('all')}>Productos con precio <span>{tabCounts.all}</span></button>
                <button type="button" role="tab" aria-selected={productTab === 'active'} className={`tab validated-tab ${productTab === 'active' ? 'active' : ''}`} onClick={() => selectProductTab('active')}>Validados <span>{tabCounts.active}</span></button>
                <button type="button" role="tab" aria-selected={productTab === 'review'} className={`tab alert-tab ${productTab === 'review' ? 'active' : ''}`} onClick={() => selectProductTab('review')}>Por revisar <span>{tabCounts.review}</span></button>
                <button type="button" role="tab" aria-selected={productTab === 'unpriced'} className={`tab draft-tab ${productTab === 'unpriced' ? 'active' : ''}`} onClick={() => selectProductTab('unpriced')}>Productos sin precio <span>{tabCounts.unpriced}</span></button>
                <button type="button" role="tab" aria-selected={productTab === 'blocked'} className={`tab ${productTab === 'blocked' ? 'active' : ''}`} onClick={() => selectProductTab('blocked')}>Bloqueados <span>{tabCounts.blocked}</span></button>
              </div><button className="export" onClick={exportCsv}><Icon name="upload" /> Exportar CSV</button></div>
              <div className="filters">
                <label className="search-box"><Icon name="search" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar producto, SKU o marca" /></label>
                <label className="select-wrap"><select value={category} onChange={(event) => setCategory(event.target.value)}>{categories.map((item) => <option key={item} value={item}>{item === 'All categories' ? 'Todas las categorías' : item}</option>)}</select><Icon name="chevron" size={15} /></label>
                <label className="select-wrap"><select value={shippingFilter} onChange={(event) => setShippingFilter(event.target.value)}><option value="All shipping">Todos los envíos</option><option value="Included">Envío incluido</option><option value="Separate">Envío por separado</option></select><Icon name="chevron" size={15} /></label>
                <label className="select-wrap"><select value={marginFilter} onChange={(event) => setMarginFilter(event.target.value)}><option value="All margins">Todos los márgenes</option><option value="Under 35%">Menos del 35 %</option><option value="35% and up">35 % o más</option></select><Icon name="chevron" size={15} /></label>
                <div className="daily-fx-badge">{fx?.rate ? <><a href={fx.sourceUrl} target="_blank" rel="noreferrer">Tipo de cambio oficial DOF · 1 USD = {Number(fx.rate).toFixed(4)} MXN</a><small>1 MXN = {(1 / Number(fx.rate)).toFixed(6)} USD · Última publicación: {fx.date}</small><small>{fx.stale ? '⚠ No se pudo actualizar · último tipo de cambio obtenido' : 'Actualización automática · revisión cada hora'}</small></> : 'Tipo de cambio oficial DOF no disponible'}</div>
                <span className="result-count">{filtered.length} productos · {retainedIds ? 'Orden conservado durante la edición' : productTab === 'blocked' ? 'Venta bloqueada' : productTab === 'unpriced' ? 'Precio de venta por definir' : 'Revisar primero'}</span>
                {retainedIds && <button type="button" className="btn secondary" onClick={() => { setRetainedCatalogue(null); setProductPage(1); }}>Actualizar el orden</button>}
              </div>
              <CataloguePagination {...paginationProps} />
              <div className="table-wrap">
                <table>
                  <thead><tr><th className="product-col">Producto / marca</th><th>Tienda</th><th>Costo de envío · USD</th><th>Precio Railway</th><th>Costo CJ · USD</th><th>Precio de venta</th><th>Actualizar precio WooCommerce</th><th>Temu</th><th>Amazon</th><th>Ruta y plazo</th><th>Inventario</th><th>Margen</th><th>Editor</th><th>Sincronización</th><th /></tr></thead>
                  <tbody>{pageProducts.map((product) => {
                    const margin = calculateProductMargin(product);
                    const percent = Math.round(margin.marginRate * 100);
                    const audit = productAudits.get(product);
                    const publishedCurrent = isPublishedCurrent(product);
                    const pendingListing = needsWooListing(product);
                    return (
                      <tr key={product.id} className={productRowClass(product, audit)} onFocusCapture={retainWorkingCatalogue}>
                        <td><div className="product-cell"><ProductVisual product={product} /><div><strong>{product.productUrl ? <a href={product.productUrl} target="_blank" rel="noreferrer">{product.name}</a> : product.name}</strong><span>{product.brand} · {product.sku}</span>{product.marketImport?.status === 'pending_us_review' && <small className="status review">Importado de MX · preparar precio y envío para US{product.marketImport.sourceBlocked ? ' · origen bloqueado' : ''}</small>}<small className={`status ${product.wooFrozen ? 'blocked' : product.status === 'paused' || product.status === 'review' ? 'review' : product.stock <= 10 ? 'low-stock' : ''}`}>{product.wooFrozen ? 'Bloqueado en WooCommerce' : pendingListing ? 'Borrador · agregar a WooCommerce' : productStatusLabels[product.status] || product.status}</small>{audit.issues.length > 0 && <small className="product-alert-reason">⚠ {audit.issues[0].message}</small>}<CatalogSources product={product} />{product.wooFrozen ? <span className="sale-blocked-badge">⛔ Venta bloqueada</span> : wooListingIdentity(product) && <button type="button" className="block-sale-button" disabled={blockingProductId === product.id} onClick={() => blockProductSale(product)}>{blockingProductId === product.id ? 'Bloqueando…' : 'Bloquear la venta'}</button>}</div></div></td>
                        <td><span className={`market-badge ${marketFor(product) === 'USA' ? 'usa' : 'mexico'}`}>{marketFor(product) !== 'Both' && <span className={`flag ${marketFor(product) === 'USA' ? 'us' : 'mx'}`} />}{marketFor(product)}</span></td>
                        <td className="shipping-cost-cell"><VariantFreight product={product} onUpdated={(id, freight) => setProducts(current => current.map(item => item.id === id ? { ...item, variantFreight: freight } : item))} /></td>
                        <RailwayPriceCell product={product} />
                        <CjCostCell product={product} />
                        <SalePriceCell product={product} audit={audit} publishedCurrent={publishedCurrent} />
                        <CjPriceCell key={`${product.id}-${product.saleCurrency}`} product={product} onSaved={savePriceProposal} onPublished={confirmWooPricePublication} disabled={syncing || importingWp} />
                        {['Temu', 'Amazon'].map((competitorName) => {
                          const offer = product.competitors?.[competitorName.toLowerCase()];
                          const competitorTotal = offer ? Number(offer.price) + (offer.shippingIncluded ? 0 : Number(offer.shippingCost || 0)) : null;
                          const difference = offer ? Number(product.salePrice) - competitorTotal : null;
                          return <td key={competitorName} className="competitor-cell"><button type="button" onClick={() => openCompetitorEditor(product, competitorName)}><strong>{offer ? formatCurrency(offer.price, offer.currencyCode || product.saleCurrency) : '+ Agregar precio'}</strong><small className={offer?.shippingIncluded ? 'included' : 'separate'}>{offer ? (offer.shippingIncluded ? '● Envío incluido' : `○ + ${formatCurrency(offer.shippingCost, offer.currencyCode || product.saleCurrency)} de envío`) : `Manual · ${marketFor(product)}`}</small>{offer && <small>{`${difference >= 0 ? '+' : ''}${formatCurrency(difference, product.saleCurrency)} vs precio con envío`}</small>}</button></td>;
                        })}
                        <td><strong className="route">{product.shippingOrigin} <span>→</span> {product.shippingDestination}</strong><small>{product.transportMethod} · {product.minDeliveryDays}-{product.maxDeliveryDays} días</small></td>
                        <td><strong className={product.stock <= 10 ? 'danger-text' : ''}>{product.stock}</strong><small>{product.stock <= 10 ? 'Inventario bajo' : 'Disponible'}</small></td>
                        <td><div className={`margin-ring ${percent < 35 ? 'warning' : ''}`} style={{ '--margin': `${Math.max(0, Math.min(100, percent)) * 3.6}deg` }}><span>{percent}%</span></div><small>{formatCurrency(margin.profit, margin.saleCurrency)}</small><small>{margin.variantFreightComplete === true ? 'Mínimo entre variantes' : margin.variantFreightComplete === false ? 'Provisional · cotizaciones incompletas' : 'Envío por variante por revisar'}</small></td>
                        <td><strong>{product.editor || 'Sistema'}</strong><small>{product.fxUpdatedAt ? new Date(product.fxUpdatedAt).toLocaleString('es-MX') : 'Importación'}</small></td>
                        <td><small>{product.lastCjSyncAt ? new Date(product.lastCjSyncAt).toLocaleString('es-MX') : 'Nunca'}</small>{Boolean(product.cjChangeReport?.length) && <small className="danger-text">{product.cjChangeReport.length} cambios</small>}</td>
                        <td><button className="row-menu" onClick={() => openEditProduct(product)} aria-label={`Editar ${product.name}`}><Icon name="dots" /></button></td>
                      </tr>
                    );
                  })}{!pageProducts.length && <tr><td colSpan={15} className="empty" role="status">{productsLoading ? 'Cargando productos…' : error ? 'No se pudieron cargar los datos. Actualiza la página para reintentar.' : 'Ningún producto coincide con estos filtros.'}</td></tr>}</tbody>
                </table>
              </div>
              <CataloguePagination {...paginationProps} />
            </section>}
          </div>
        </section>

        {modalOpen && (
          <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setModalOpen(false)}>
            <form className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title" onSubmit={saveProduct}>
              <div className="modal-head"><div><span>{editingProduct.id ? 'EDITAR PRODUCTO DEL CATÁLOGO' : 'NUEVO PRODUCTO DEL CATÁLOGO'}</span><h2 id="modal-title">{editingProduct.id ? 'Editar producto' : 'Agregar un producto'}</h2></div><button type="button" onClick={() => setModalOpen(false)} aria-label="Cerrar"><Icon name="close" /></button></div>
              <div className="modal-body">
                <div className="cj-import"><span className="cj-mark">CJ</span><div><strong>Importar desde CJdropshipping</strong><p>Pega un enlace de producto CJ, PID o SKU para completar costos, inventario y rutas de envío.</p></div><button type="button" onClick={importCj}>Importar</button></div>
                <label>Enlace CJ, PID o SKU<input value={editingProduct.cjProductUrl || editingProduct.pid || editingProduct.cjSku} onChange={(event) => updateField('cjProductUrl', event.target.value)} placeholder="CJNS-24018" /></label>
                <label>Nombre del producto<input required value={editingProduct.name} onChange={(event) => updateField('name', event.target.value)} placeholder="Essential Training Set" /></label>
                <div className="form-grid"><label>Tienda<select value={editingProduct.siteId} onChange={(event) => updateField('siteId', event.target.value)}><option value="dosalga-usa">Dosalga USA</option><option value="dosalga-mexico">Dosalga México</option><option value="both">Ambas tiendas</option></select></label><label>Marca<input value={editingProduct.brand} onChange={(event) => updateField('brand', event.target.value)} /></label></div>
                <div className="form-grid"><label>Categoría<input value={editingProduct.category} onChange={(event) => updateField('category', event.target.value)} /></label><label>SKU Dosalga<input value={editingProduct.sku} onChange={(event) => updateField('sku', event.target.value)} /></label></div>
                <div className="form-grid three"><label>Moneda de origen<select value={editingProduct.sourceCurrency} onChange={(event) => { const sourceCurrency = event.target.value; setEditingProduct((current) => ({ ...current, sourceCurrency, sourceManagedByAdmin: true, salePrice: convertSourcePrice(current.sourcePrice, sourceCurrency, current.saleCurrency, current.exchangeRate) })); }}><option>USD</option><option>MXN</option></select></label><label>Precio de origen<input type="number" step="0.01" value={editingProduct.sourcePrice} onChange={(event) => { const sourcePrice = Number(event.target.value); setEditingProduct((current) => ({ ...current, sourcePrice, sourceManagedByAdmin: true, salePrice: convertSourcePrice(sourcePrice, current.sourceCurrency, current.saleCurrency, current.exchangeRate) })); }} /></label><label>Moneda de la tienda<input value={editingProduct.saleCurrency} readOnly /></label></div>
                <div className="form-grid three"><label>FX USD/MXN<input type="number" step="0.01" value={editingProduct.exchangeRate} onChange={(event) => { const exchangeRate = Number(event.target.value); setEditingProduct((current) => ({ ...current, exchangeRate, sourceManagedByAdmin: true, salePrice: convertSourcePrice(current.sourcePrice, current.sourceCurrency, current.saleCurrency, exchangeRate) })); }} /></label><label>Precio de venta calculado<input type="number" step="0.01" value={editingProduct.salePrice} readOnly /></label><label>Costo CJ · USD<input type="number" step="0.01" value={editingProduct.cjCost} onChange={(event) => updateField('cjCost', Number(event.target.value))} /></label></div>
                <div className="form-grid"><label>Costo de envío<input type="number" step="0.01" value={editingProduct.shippingCost} onChange={(event) => updateField('shippingCost', Number(event.target.value))} /></label><label>Modalidad de envío<select value={editingProduct.shippingIncluded ? 'included' : 'separate'} onChange={(event) => updateField('shippingIncluded', event.target.value === 'included')}><option value="included">Incluido en el precio</option><option value="separate">Cobrado por separado</option></select></label></div>
                <div className="form-grid three"><label>Origen<input value={editingProduct.shippingOrigin} onChange={(event) => updateField('shippingOrigin', event.target.value)} /></label><label>Destino<input value={editingProduct.shippingDestination} onChange={(event) => updateField('shippingDestination', event.target.value)} /></label><label>Método<input value={editingProduct.transportMethod} onChange={(event) => updateField('transportMethod', event.target.value)} /></label></div>
                <div className="form-grid three"><label>Días mínimos<input type="number" value={editingProduct.minDeliveryDays} onChange={(event) => updateField('minDeliveryDays', Number(event.target.value))} /></label><label>Días máximos<input type="number" value={editingProduct.maxDeliveryDays} onChange={(event) => updateField('maxDeliveryDays', Number(event.target.value))} /></label><label>Inventario<input type="number" value={editingProduct.stock} onChange={(event) => updateField('stock', Number(event.target.value))} /></label></div>
                <div className="form-grid"><label>Estado<select value={editingProduct.status} onChange={(event) => updateField('status', event.target.value)}><option value="review">Revisar</option><option value="approved">Activo</option><option value="ordered">Pedido realizado</option><option value="paused">Pausado</option></select></label><label>SKU/PID CJ<input value={editingProduct.cjSku || editingProduct.pid} onChange={(event) => updateField('cjSku', event.target.value)} /></label></div>
                <div className="preview-margin"><span>Margen estimado</span><strong>{formatPercent(currentMargin.marginRate)}</strong><small>{formatCurrency(currentMargin.profit, currentMargin.saleCurrency)} neto · precio de venta - costo CJ{editingProduct.shippingIncluded ? ' - envío incluido' : ''}</small></div>
              </div>
              <div className="modal-actions">{editingProduct.id && <button type="button" className="btn danger" onClick={() => archiveProduct(editingProduct)}>Archivar</button>}<button type="button" className="btn secondary" onClick={() => setModalOpen(false)}>Cancelar</button><button className="btn primary" type="submit">{editingProduct.id ? 'Guardar producto' : 'Crear producto'}</button></div>
            </form>
          </div>
        )}
        {pricingRulesOpen && (
          <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setPricingRulesOpen(false)}>
            <form className="modal pricing-rules-modal" role="dialog" aria-modal="true" aria-labelledby="pricing-rules-title" onSubmit={savePricingRule}>
              <div className="modal-head"><div><span>CONTROL DEL CATÁLOGO</span><h2 id="pricing-rules-title">Reglas de precios</h2></div><button type="button" onClick={() => setPricingRulesOpen(false)} aria-label="Cerrar"><Icon name="close" /></button></div>
              <div className="modal-body">
                <p className="history-note">Estas reglas se guardan en Railway PostgreSQL y se aplican en la próxima importación WP para evitar una doble conversión de moneda.</p>
                {pricingRulesLoading ? <p className="history-note">Cargando reglas…</p> : <>
                  <div className="form-grid"><label>Tienda<select value={pricingRuleDraft.storeCode} onChange={(event) => setPricingRuleDraft((current) => ({ ...current, storeCode: event.target.value }))}><option value="MX">Dosalga México</option><option value="US">Dosalga USA</option></select></label><label>Identificador de categoría<input required value={pricingRuleDraft.categorySlug} onChange={(event) => setPricingRuleDraft((current) => ({ ...current, categorySlug: event.target.value }))} placeholder="caps" /></label></div>
                  <div className="form-grid"><label>Moneda importada / de origen<select value={pricingRuleDraft.sourceCurrency} onChange={(event) => setPricingRuleDraft((current) => ({ ...current, sourceCurrency: event.target.value }))}><option>MXN</option><option>USD</option></select></label><label>Moneda mostrada<select value={pricingRuleDraft.displayCurrency} onChange={(event) => setPricingRuleDraft((current) => ({ ...current, displayCurrency: event.target.value }))}><option>MXN</option><option>USD</option></select></label></div>
                  <div className="form-grid"><label>Modo de precio<select value={pricingRuleDraft.priceMode} onChange={(event) => setPricingRuleDraft((current) => ({ ...current, priceMode: event.target.value }))}><option value="native">Precio original WooCommerce</option><option value="storefront">Precio mostrado en la tienda</option><option value="convert">Convertir el precio de origen</option></select></label><label>Tipo de cambio<input type="number" min="0.000001" step="0.000001" required value={pricingRuleDraft.exchangeRate} onChange={(event) => setPricingRuleDraft((current) => ({ ...current, exchangeRate: event.target.value }))} /></label></div>
                  <label className="rule-checkbox"><input type="checkbox" checked={pricingRuleDraft.active !== false} onChange={(event) => setPricingRuleDraft((current) => ({ ...current, active: event.target.checked }))} /> Aplicar esta regla en la próxima importación</label>
                  <label>Notas<textarea value={pricingRuleDraft.notes || ''} onChange={(event) => setPricingRuleDraft((current) => ({ ...current, notes: event.target.value }))} rows="3" placeholder="Motivo para usar el precio original en MXN…" /></label>
                  {pricingRuleDraft.storeCode === 'MX' && pricingRuleDraft.categorySlug === 'caps' && <div className="wp-repair-box"><strong>Corregir el catálogo público CAPS MX</strong><p>Actualiza los datos de moneda en WooCommerce para que dosalga.online deje de multiplicar el precio original en MXN por USD/MXN. Los importes de los productos se conservan.</p><button type="button" className="btn danger" onClick={repairCapsInWordPress} disabled={repairingCaps}>{repairingCaps ? 'Actualizando WordPress…' : 'Aplicar CAPS MXN a WordPress'}</button></div>}
                  <div className="pricing-rule-list"><strong>Reglas guardadas</strong>{pricingRules.length ? pricingRules.map((rule) => <button type="button" key={`${rule.storeCode}-${rule.categorySlug}`} onClick={() => setPricingRuleDraft(rule)}><span>{rule.storeCode} · {rule.categorySlug}</span><small>{rule.priceMode} · {rule.sourceCurrency} → {rule.displayCurrency}</small></button>) : <small>Todavía no hay reglas guardadas.</small>}</div>
                </>}
              </div>
              <div className="modal-actions"><button type="button" className="btn secondary" onClick={() => setPricingRulesOpen(false)}>Cerrar</button><button className="btn primary" type="submit" disabled={savingPricingRule || pricingRulesLoading}>{savingPricingRule ? 'Guardando…' : 'Guardar regla'}</button></div>
            </form>
          </div>
        )}
        {competitorEditor && (
          <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setCompetitorEditor(null)}>
            <form className="modal competitor-modal" role="dialog" aria-modal="true" onSubmit={saveCompetitor}>
              <div className="modal-head"><div><span>PRECIO MANUAL DEL MERCADO · {marketFor(competitorEditor.product)}</span><h2>Comparación con {competitorEditor.competitorName}</h2></div><button type="button" onClick={() => setCompetitorEditor(null)} aria-label="Cerrar"><Icon name="close" /></button></div>
              <div className="modal-body">
                <div className="competitor-product"><ProductVisual product={competitorEditor.product} /><div><strong>{competitorEditor.product.name}</strong><span>{competitorEditor.product.sku} · Dosalga {formatCurrency(competitorEditor.product.salePrice, competitorEditor.product.saleCurrency)}</span></div></div>
                <div className="form-grid"><label>Precio de {competitorEditor.competitorName} ({competitorEditor.product.saleCurrency})<input required min="0" type="number" step="0.01" value={competitorEditor.price} onChange={(event) => setCompetitorEditor((current) => ({ ...current, price: event.target.value }))} /></label><label>Modalidad de envío<select value={competitorEditor.shippingIncluded ? 'included' : 'separate'} onChange={(event) => setCompetitorEditor((current) => ({ ...current, shippingIncluded: event.target.value === 'included' }))}><option value="included">Incluido en el precio</option><option value="separate">Cobrado por separado</option></select></label></div>
                {!competitorEditor.shippingIncluded && <label>Costo de envío ({competitorEditor.product.saleCurrency})<input required min="0" type="number" step="0.01" value={competitorEditor.shippingCost} onChange={(event) => setCompetitorEditor((current) => ({ ...current, shippingCost: event.target.value }))} /></label>}
                <label>Enlace del producto (opcional)<input type="url" value={competitorEditor.url} onChange={(event) => setCompetitorEditor((current) => ({ ...current, url: event.target.value }))} placeholder={`https://${competitorEditor.competitorName.toLowerCase()}...`} /></label>
                <p className="history-note">Cada registro crea un historial de precio con fecha en Railway. Los valores MX y US se mantienen separados.</p>
              </div>
              <div className="modal-actions"><button type="button" className="btn secondary" onClick={() => setCompetitorEditor(null)}>Cancelar</button><button className="btn primary" type="submit" disabled={savingCompetitor}>{savingCompetitor ? 'Guardando…' : 'Guardar comparación'}</button></div>
            </form>
          </div>
        )}
        {toast && <div className="toast"><span>✓</span>{toast}</div>}
      </main>
    </>
  );
}

export async function getServerSideProps(context) {
  const { authenticatedPage } = await import('@/lib/adminAuth');
  return authenticatedPage(context);
}
