export const CURRENCY_META = {
  USD: { name: 'Dólar Estadounidense', symbol: '$', decimals: 2 },
  EUR: { name: 'Euro', symbol: '€', decimals: 2 },
  ARS: { name: 'Peso Argentino', symbol: '$', decimals: 2 },
  COP: { name: 'Peso Colombiano', symbol: '$', decimals: 0 },
};

export const CURRENCY_ORDER = ['ARS', 'COP', 'EUR', 'USD'];

export const ARS_VARIANTS = {
  mep: { label: 'MEP', shortLabel: 'MEP' },
  blue: { label: 'Blue', shortLabel: 'Blue' },
  oficial: { label: 'Oficial', shortLabel: 'Oficial' },
};

const STORAGE_KEY_RATES = 'vr_rates_cache_v1';
const STORAGE_KEY_VARIANT = 'vr_ars_variant_v1';
const STORAGE_KEY_BASE = 'vr_last_base_v1';
const STORAGE_KEY_AMOUNT = 'vr_last_amount_v1';
const STALE_AFTER_MS = 24 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 6500;

export function createSeedCache() {
  return {
    fetchedAt: 0,
    isSeed: true,
    globalSource: 'referencia inicial',
    arsSource: 'referencia inicial',
    globalRatesPerUsd: {
      USD: 1,
      EUR: 0.9334,
      COP: 3457.21,
      ARS: 1617.68,
    },
    arsRatesPerUsd: {
      mep: 1678.5,
      blue: 1695.0,
      oficial: 1645.0,
    },
  };
}

export function parseAmountInput(rawValue) {
  if (typeof rawValue === 'number') {
    return Number.isFinite(rawValue) && rawValue >= 0 ? rawValue : 0;
  }
  const str = String(rawValue ?? '').trim();
  if (!str) return 0;

  let cleaned = str.replace(/\s+/g, '');
  const hasComma = cleaned.includes(',');
  const hasDot = cleaned.includes('.');

  if (hasComma && hasDot) {
    // Whichever appears last is the decimal separator.
    if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
      cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      cleaned = cleaned.replace(/,/g, '');
    }
  } else if (hasComma) {
    // Single comma -> decimal separator (es-ES / mobile Spanish keyboards)
    cleaned = cleaned.replace(',', '.');
  }

  const parsed = Number(cleaned);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

export function computeEffectiveRates(cache, arsVariant = 'mep') {
  const baseCache = cache && cache.globalRatesPerUsd ? cache : createSeedCache();
  const g = baseCache.globalRatesPerUsd || {};
  const arsMap = baseCache.arsRatesPerUsd || {};

  const arsRate =
    arsMap[arsVariant] ||
    arsMap.mep ||
    arsMap.blue ||
    arsMap.oficial ||
    g.ARS ||
    1678.5;

  return {
    USD: 1,
    EUR: Number(g.EUR) > 0 ? Number(g.EUR) : 0.9334,
    COP: Number(g.COP) > 0 ? Number(g.COP) : 3457.21,
    ARS: Number(arsRate) > 0 ? Number(arsRate) : 1678.5,
  };
}

export function convertCurrency(amount, baseCode, targetCode, effectiveRates) {
  const safeAmount = Number.isFinite(amount) && amount >= 0 ? amount : 0;
  const baseRate = effectiveRates[baseCode];
  const targetRate = effectiveRates[targetCode];
  if (!baseRate || !targetRate) return 0;
  return (safeAmount / baseRate) * targetRate;
}

export function formatNumberEs(value, decimals) {
  return new Intl.NumberFormat('es-ES', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}

export function formatCurrencyValue(value, code) {
  const meta = CURRENCY_META[code] || { symbol: '$', decimals: 2 };
  return `${meta.symbol} ${formatNumberEs(value, meta.decimals)}`;
}

export function formatUnitRate(baseCode, targetCode, effectiveRates, arsVariant = 'mep') {
  const unitRate = convertCurrency(1, baseCode, targetCode, effectiveRates);
  let decimals = 2;
  if (targetCode === 'COP') {
    decimals = unitRate < 10 ? 2 : 0;
  } else if (unitRate < 1) {
    decimals = 5;
  } else if (unitRate < 10) {
    decimals = 4;
  }
  const variantTag =
    baseCode === 'ARS' || targetCode === 'ARS'
      ? ` (${ARS_VARIANTS[arsVariant]?.shortLabel || 'MEP'})`
      : '';
  return `1 ${baseCode} = ${formatNumberEs(unitRate, decimals)} ${targetCode}${variantTag}`;
}

export function isCacheStale(cache, nowMs = Date.now()) {
  if (!cache || cache.isSeed || !cache.fetchedAt) return true;
  return nowMs - cache.fetchedAt > STALE_AFTER_MS;
}

export function formatUpdatedTimestamp(cache) {
  if (!cache || cache.isSeed || !cache.fetchedAt) {
    return 'Tasas de referencia iniciales (conecta para actualizar)';
  }
  try {
    const formatted = new Intl.DateTimeFormat('es-ES', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(cache.fetchedAt));
    return `Última actualización: ${formatted}`;
  } catch {
    return 'Última actualización guardada localmente';
  }
}

export function loadCachedRates() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_RATES);
    if (!raw) return createSeedCache();
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.globalRatesPerUsd || !parsed.arsRatesPerUsd) {
      return createSeedCache();
    }
    return parsed;
  } catch {
    return createSeedCache();
  }
}

export function saveCachedRates(cache) {
  try {
    localStorage.setItem(STORAGE_KEY_RATES, JSON.stringify(cache));
  } catch {
    // Ignore quota errors cleanly
  }
}

export function loadRatesPreferences() {
  let arsVariant = 'mep';
  let baseCurrency = 'USD';
  let amount = '100';
  try {
    const v = localStorage.getItem(STORAGE_KEY_VARIANT);
    if (v && ARS_VARIANTS[v]) arsVariant = v;
    const b = localStorage.getItem(STORAGE_KEY_BASE);
    if (b && CURRENCY_META[b]) baseCurrency = b;
    const a = localStorage.getItem(STORAGE_KEY_AMOUNT);
    if (typeof a === 'string' && a.length > 0) amount = a;
  } catch {
    // Ignore storage access errors
  }
  return { arsVariant, baseCurrency, amount };
}

export function saveRatesPreferences({ arsVariant, baseCurrency, amount }) {
  try {
    if (arsVariant && ARS_VARIANTS[arsVariant]) {
      localStorage.setItem(STORAGE_KEY_VARIANT, arsVariant);
    }
    if (baseCurrency && CURRENCY_META[baseCurrency]) {
      localStorage.setItem(STORAGE_KEY_BASE, baseCurrency);
    }
    if (typeof amount === 'string') {
      localStorage.setItem(STORAGE_KEY_AMOUNT, amount);
    }
  } catch {
    // Ignore storage access errors
  }
}

async function fetchJsonWithTimeout(url, timeoutMs = FETCH_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      cache: 'no-store',
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchGlobalFx() {
  try {
    const data = await fetchJsonWithTimeout('https://open.er-api.com/v6/latest/USD');
    if (data && data.result === 'success' && data.rates && data.rates.EUR && data.rates.COP) {
      return {
        source: 'open.er-api.com',
        rates: {
          USD: 1,
          EUR: Number(data.rates.EUR),
          COP: Number(data.rates.COP),
          ARS: Number(data.rates.ARS) || 0,
        },
      };
    }
    throw new Error('Esquema inesperado en open.er-api.com');
  } catch {
    const fallback = await fetchJsonWithTimeout(
      'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json'
    );
    const usd = fallback && fallback.usd;
    if (!usd || !usd.eur || !usd.cop) {
      throw new Error('No se pudieron obtener tasas globales');
    }
    return {
      source: 'currency-api (jsDelivr)',
      rates: {
        USD: 1,
        EUR: Number(usd.eur),
        COP: Number(usd.cop),
        ARS: Number(usd.ars) || 0,
      },
    };
  }
}

export async function fetchArsRates() {
  try {
    const items = await fetchJsonWithTimeout('https://dolarapi.com/v1/dolares');
    if (!Array.isArray(items)) {
      throw new Error('Formato inesperado en dolarapi.com');
    }
    const byCasa = {};
    for (const item of items) {
      if (item && item.casa) {
        byCasa[item.casa] = item;
      }
    }
    const pickSell = (entry) => {
      if (!entry) return 0;
      const val = Number(entry.venta || entry.compra || 0);
      return Number.isFinite(val) && val > 0 ? val : 0;
    };

    const oficial = pickSell(byCasa.oficial);
    const blue = pickSell(byCasa.blue);
    const mep = pickSell(byCasa.bolsa) || blue || oficial;

    if (!oficial && !blue && !mep) {
      throw new Error('Sin cotizaciones válidas en dolarapi.com');
    }

    return {
      source: 'dolarapi.com',
      rates: {
        mep,
        blue: blue || mep,
        oficial: oficial || mep,
      },
    };
  } catch {
    const fallback = await fetchJsonWithTimeout('https://api.bluelytics.com.ar/v2/latest');
    const oficial = Number(fallback?.oficial?.value_sell || fallback?.oficial?.value_avg || 0);
    const blue = Number(fallback?.blue?.value_sell || fallback?.blue?.value_avg || 0);
    if (!oficial && !blue) {
      throw new Error('No se pudieron obtener cotizaciones de ARS');
    }
    return {
      source: 'bluelytics.com.ar',
      rates: {
        mep: blue || oficial,
        blue: blue || oficial,
        oficial: oficial || blue,
      },
    };
  }
}

export async function refreshRates(currentCache) {
  const prev = currentCache && currentCache.globalRatesPerUsd ? currentCache : createSeedCache();
  const [globalRes, arsRes] = await Promise.allSettled([fetchGlobalFx(), fetchArsRates()]);

  let updatedAny = false;
  const next = {
    fetchedAt: prev.fetchedAt,
    isSeed: Boolean(prev.isSeed),
    globalSource: prev.globalSource,
    arsSource: prev.arsSource,
    globalRatesPerUsd: { ...prev.globalRatesPerUsd },
    arsRatesPerUsd: { ...prev.arsRatesPerUsd },
  };

  if (globalRes.status === 'fulfilled' && globalRes.value?.rates) {
    next.globalRatesPerUsd = {
      ...next.globalRatesPerUsd,
      ...globalRes.value.rates,
    };
    next.globalSource = globalRes.value.source;
    updatedAny = true;
  }

  if (arsRes.status === 'fulfilled' && arsRes.value?.rates) {
    next.arsRatesPerUsd = {
      ...next.arsRatesPerUsd,
      ...arsRes.value.rates,
    };
    next.arsSource = arsRes.value.source;
    updatedAny = true;
  }

  if (updatedAny) {
    next.fetchedAt = Date.now();
    next.isSeed = false;
    saveCachedRates(next);
  }

  return {
    cache: next,
    updatedAny,
    globalOk: globalRes.status === 'fulfilled',
    arsOk: arsRes.status === 'fulfilled',
  };
}
