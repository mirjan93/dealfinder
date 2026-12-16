// Live listing sources, all through SerpApi (https://serpapi.com).
// Market 'us' searches the US sites in USD; 'eu' searches the German sites (ebay.de, amazon.de) in EUR.
// Each source turns SerpApi's JSON into the same listing shape:
// { site, title, desc, price, kind: 'sold'|'asking'|'auction', condition, ship, loc, link, thumb, soldCount }

const num = v => {
  if (typeof v === 'number') return v;
  if (v && typeof v === 'object') return num(v.extracted ?? v.value ?? v.from);
  const n = parseFloat(String(v ?? '').replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) ? n : null;
};
const str = v => (v == null ? '' : typeof v === 'string' ? v : Array.isArray(v) ? v.filter(x => typeof x === 'string').join(' · ') : '');
const https = u => (typeof u === 'string' && u.startsWith('https://') ? u : '');

export const SOURCES = {
  ebay: {
    label: 'eBay',
    params: (q, opt) => ({ engine: 'ebay', _nkw: q, ebay_domain: opt.market === 'eu' ? 'ebay.de' : 'ebay.com', _ipg: 60 }),
    parse: (j) => (j.organic_results || []).filter(r => !r.sponsored).map(r => ({
      site: 'eBay',
      title: str(r.title),
      desc: [str(r.subtitle), r.quantity_sold ? str(r.quantity_sold) : ''].filter(Boolean).join(' · '),
      price: num(r.price?.from ?? r.price),
      kind: /auction/i.test(str(r.buying_format) + str(r.buying_format_text)) ? 'auction' : 'asking',
      condition: str(r.condition),
      ship: str(r.shipping),
      loc: str(r.location).replace(/^Located in /, ''),
      link: https(r.link),
      thumb: https(r.thumbnail),
      soldCount: num(r.extracted_quantity_sold) || 0
    }))
  },
  facebook: {
    label: 'Facebook Marketplace',
    params: (q, opt) => ({ engine: 'facebook_marketplace', q, location: opt.market === 'eu' ? opt.fbLocationEu : opt.fbLocation }),
    parse: (j) => (j.organic_results || []).map(r => ({
      site: 'Facebook Marketplace',
      title: str(r.title || r.name),
      desc: str(r.details),
      price: num(r.extracted_price ?? r.price),
      kind: r.is_sold ? 'sold' : 'asking',
      condition: '',
      ship: str(r.delivery_types),
      loc: str(r.location),
      link: https(r.link),
      thumb: https(r.thumbnail),
      when: str(r.listed_at)
    }))
  },
  google: {
    label: 'Google Shopping',
    params: (q, opt) => ({ engine: 'google_shopping', q, gl: opt.market === 'eu' ? 'de' : 'us', hl: 'en' }),
    parse: (j) => (j.shopping_results || []).map(r => ({
      site: str(r.source) || 'Google Shopping',
      title: str(r.title),
      desc: [str(r.snippet), str(r.extensions)].filter(Boolean).join(' · '),
      price: num(r.extracted_price ?? r.price),
      kind: 'asking',
      condition: str(r.second_hand_condition) || 'New',
      ship: str(r.delivery),
      loc: '',
      link: https(r.product_link) || https(r.link),
      thumb: https(r.thumbnail)
    }))
  },
  amazon: {
    label: 'Amazon',
    params: (q, opt) => ({ engine: 'amazon', k: q, amazon_domain: opt.market === 'eu' ? 'amazon.de' : 'amazon.com' }),
    parse: (j) => (j.organic_results || []).filter(r => !r.sponsored).map(r => ({
      site: 'Amazon',
      title: str(r.title),
      desc: r.rating ? `${r.rating} stars${r.reviews ? `, ${r.reviews} reviews` : ''}` : '',
      price: num(r.extracted_price ?? r.price),
      kind: 'asking',
      condition: /renewed|refurb/i.test(str(r.title)) ? 'Refurbished' : 'New',
      ship: str(r.delivery),
      loc: '',
      link: https(r.link_clean) || https(r.link),
      thumb: https(r.thumbnail)
    }))
  },
  walmart: {
    label: 'Walmart',
    usOnly: true,
    params: (q) => ({ engine: 'walmart', query: q }),
    parse: (j) => (j.organic_results || []).map(r => ({
      site: 'Walmart',
      title: str(r.title),
      desc: r.seller_name ? `Sold by ${str(r.seller_name)}` : '',
      price: num(r.primary_offer?.offer_price ?? r.primary_offer?.min_price),
      kind: 'asking',
      condition: /refurb|renewed|restored/i.test(str(r.title)) ? 'Refurbished' : 'New',
      ship: '',
      loc: '',
      link: https(r.product_page_url),
      thumb: https(r.thumbnail)
    }))
  }
};

export const DEFAULT_SOURCES = ['ebay', 'facebook', 'google'];

export function median(a) {
  const s = a.filter(n => Number.isFinite(n)).sort((x, y) => x - y), m = s.length >> 1;
  return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null;
}

// Market summary from the listings that match the search
export function summarize(items) {
  const ok = items.filter(i => i.match !== false && i.price > 0);
  const sold = ok.filter(i => i.kind === 'sold').map(i => i.price);
  const asking = ok.filter(i => i.kind !== 'sold').map(i => i.price);
  return {
    count: items.length,
    matched: ok.length,
    medianSold: median(sold),
    soldCount: sold.length,
    medianAsking: median(asking),
    lowestAsking: asking.length ? Math.min(...asking) : null,
    highestAsking: asking.length ? Math.max(...asking) : null,
    reference: median(sold) ?? median(asking)
  };
}

export const LEVELS = [
  [0.75, 'Excellent deal', 'Priced to sell fast'],
  [0.9, 'Good deal', 'Competitive price'],
  [1.05, 'Fair price', 'At market price'],
  [1.2, 'A bit high', 'Above market, slower sale'],
  [Infinity, 'Overpriced', 'Too high, likely won’t sell']
];
export const level = (price, ref) => (price > 0 && ref > 0 ? LEVELS.findIndex(l => price / ref <= l[0]) : -1);

export async function fetchSource(id, q, opt) {
  const src = SOURCES[id];
  if (src.usOnly && opt.market === 'eu') return [];
  const url = new URL('https://serpapi.com/search.json');
  for (const [k, v] of Object.entries({ ...src.params(q, opt), api_key: opt.serpKey })) url.searchParams.set(k, String(v));
  const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
  const j = await r.json().catch(() => ({}));
  // "Hasn't returned any results" is an empty search, not a failure
  if (r.ok && /hasn.t returned any results|no results/i.test(String(j.error || ''))) return [];
  if (!r.ok || j.error) throw new Error(j.error || `SerpApi returned ${r.status}`);
  return src.parse(j).filter(i => i.title && i.price > 0).slice(0, 25);
}
