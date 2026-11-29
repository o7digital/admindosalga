export function pricingFallback(minimum, error) {
  const reason = error?.status === 402
    ? 'Hugging Face: revisa los créditos o la facturación (HTTP 402).'
    : error?.message || 'Sugerencia de IA no disponible.';
  return {
    price: minimum, provider: 'calculation',
    reason: 'Precio calculado para un margen objetivo del 35 %, después de las comisiones e impuestos configurados, con la variante más costosa.',
    providerError: reason,
  };
}

export function parseAiPrice(content, minimum) {
  const parsed = JSON.parse(String(content).replace(/^```(?:json)?\s*|\s*```$/g, '').trim());
  const price = Number(parsed.price);
  if (!Number.isFinite(price) || price < minimum || price > 99999999.99 || typeof parsed.reason !== 'string') {
    throw new Error('Sugerencia de Hugging Face inválida.');
  }
  return { price: Math.ceil(price * 100) / 100, reason: parsed.reason.slice(0, 500), provider: 'huggingface' };
}
