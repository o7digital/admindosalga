import { hasSalePrice, isSaleBlocked, needsWooListing } from './wooListing.mjs';
import { isPublishedCurrent } from './productAlerts.mjs';
import { isRecentlyValidated } from './catalogueFilters.mjs';

export function catalogueList(product) {
  if (product.archived || product.status === 'archived') return null;
  if (isSaleBlocked(product)) return 'blocked';
  return hasSalePrice(product) && !needsWooListing(product) ? 'priced' : 'unpriced';
}

export function needsProductReview(product) {
  return catalogueList(product) === 'priced' && !isPublishedCurrent(product);
}

export function matchesCatalogueTab(product, tab = 'all') {
  const list = catalogueList(product);
  if (tab === 'blocked' || tab === 'unpriced') return list === tab;
  if (list !== 'priced') return false;
  if (tab === 'recent') return isRecentlyValidated(product);
  if (tab === 'active') return isPublishedCurrent(product);
  if (tab === 'review') return needsProductReview(product);
  return tab === 'all';
}

// Retaining the working order must never retain an obsolete queue membership.
// A confirmed sale leaves pending/unpriced immediately and enters Validated.
export function canRetainCatalogueRow(product, tab) {
  return matchesCatalogueTab(product, tab);
}

export function catalogueTabCounts(products) {
  const counts = { all: 0, active: 0, review: 0, unpriced: 0, blocked: 0 };
  for (const product of products) {
    const list = catalogueList(product);
    if (list === 'priced') {
      counts.all++;
      counts[isPublishedCurrent(product) ? 'active' : 'review']++;
    } else if (list) counts[list]++;
  }
  return counts;
}
