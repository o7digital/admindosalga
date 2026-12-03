import test from 'node:test';
import assert from 'node:assert/strict';
import { originalProductImage, productImageSources } from '../lib/productImages.mjs';

test('legacy WordPress crops load the full photo first and retain the stored URL as a fallback', () => {
  const thumbnail = 'https://wp.example/wp-content/uploads/2026/11/camisa-1-300x300.jpg';
  assert.deepEqual(productImageSources({ imageUrl: thumbnail }), [
    'https://wp.example/wp-content/uploads/2026/11/camisa-1.jpg', thumbnail,
  ]);
  assert.equal(originalProductImage('https://cdn.example/camisa-300x300.jpg'), 'https://cdn.example/camisa-300x300.jpg');
});

test('missing photos can recover from source snapshots and CJ without invalid or duplicate URLs', () => {
  const source = 'https://cdn.example/original.jpg';
  assert.deepEqual(productImageSources({ id: 'cj-1', sku: 'CJ+A', imageUrl: '', catalogSources: {
    woo: { data: { image: source } }, cj: { data: { image: source } },
  } }), [source, '/api/cj/image?productId=cj-1&query=CJ%2BA']);
  assert.deepEqual(productImageSources({ id: 'cj-1', pid: '123' }), ['/api/cj/image?productId=cj-1&query=123']);
  for (const value of ['javascript:alert(1)', 'data:image/png;base64,123', '/missing.jpg', {}, undefined]) {
    assert.equal(originalProductImage(value), '');
  }
});
