// The lines of the side menu: one per deal, from the whole chat.
// The first answer gives keys "m" (one deal or none) or "d0", "d1"…; a deal found later in the same chat
// gives "t<turn>" (the only deal of that follow-up) or "t<turn>d<i>". A follow-up that only re-prices a deal
// already in the chat (same name) updates that line instead of adding a new one.

// What kind of thing it is, for the filter on the weekly graph. Guessed from the name, no AI call.
const KIND_WORDS = [
  ['Phones', /\b(i ?phone|galaxy\s*(s|a|z|note)|pixel\s*\d|smart ?phones?|phones?|ipad|tablets?|galaxy tab|kindle|apple watch|smart ?watch(es)?)\b/i],
  ['Audio', /\b(headphones?|earbuds?|air ?pods|wh-?1000|bose|sonos|speakers?|soundbar|amplifier|amp|receiver|turntable|beats|jbl|audio|microphone|mic)\b/i],
  ['Computers', /\b(laptops?|notebooks?|desktops?|pcs?|computers?|mac ?book|mac ?studio|mac ?mini|mac ?pro|imac|thinkpad|latitude|optiplex|elitebook|probook|zbook|precision|inspiron|xps|surface|chromebooks?|monitors?|displays?|servers?|poweredge|proliant|workstations?|gpus?|graphics cards?|rtx|gtx|radeon|cpus?|processors?|ryzen|xeon|core i\d|ram|ddr\d|ssds?|nvme|hard drives?|hdds?|motherboards?|keyboards?|mice|mouse|docks?|docking|routers?|switch(es)?|nas|printers?|envy|pavilion|spectre|ideapad|yoga|vivobook|zenbook|rog|alienware|predator|aspire)\b/i],
  ['Home', /\b(dyson|vacuums?|roomba|kitchen|blenders?|mixers?|kitchenaid|ninja|instant pot|air fryers?|coffee|espresso|keurig|nespresso|microwaves?|fridges?|refrigerators?|washers?|dryers?|dishwashers?|furniture|sofa|chairs?|tables?|desks?|lamps?|fans?|heaters?|air purifiers?|humidifiers?|mattress|tools?|drills?|dewalt|milwaukee|makita|lawn|mowers?|grills?|appliances?|tvs?|television)\b/i]
];
export const kindOf = text => (KIND_WORDS.find(([, re]) => re.test(String(text || ''))) || ['Other'])[0];

const firstWords = t => String(t || '').replace(/\s+/g, ' ').trim().slice(0, 60);
const sameDeal = (a, b) => String(a?.name || '').trim().toLowerCase() === String(b?.name || '').trim().toLowerCase();
export const KEY = /^(m|d\d{1,2}|t\d{1,3}(d\d{1,2})?)$/;
const DAY = 864e5;

export function entries(c) {
  const meta = k => c.entries?.[k] || {};
  const turns = c.turns || [];
  // every file of the chat, in the order they were sent: the AI numbers them that way in follow-ups
  const allFiles = [...(c.input?.files || []), ...turns.flatMap(t => t.you?.files || [])];
  const ownFiles = turn => turn == null ? c.input?.files || [] : turns[turn]?.you?.files || [];
  const isImg = f => f?.kind === 'image' && f.id;
  const imgOf = (nums, turn) => {
    for (const n of nums || []) { if (isImg(allFiles[n - 1])) return allFiles[n - 1].id; if (isImg(ownFiles(turn)[n - 1])) return ownFiles(turn)[n - 1].id; }
    return null;
  };
  const firstImg = turn => ownFiles(turn).find(isImg)?.id || null;

  const lines = [];
  const add = (k, d, ref, at, status, extra) => {
    const m = meta(k), offerMax = d ? (d.range ? d.range.offerHi : d.offerUpTo) ?? null : null;
    const units = d ? (d.items || []).reduce((a, x) => a + (x.qty || 0), 0) : 0;
    const line = {
      id: c.id, k, at, status, name: m.title || extra.name, pinned: !!m.pinned, note: m.note || '', hidden: !!m.hidden,
      level: d?.level || null, offer: d?.offerUpTo ?? null, offerRange: d?.range ? [d.range.offerLo, d.range.offerHi] : null,
      approx: !(d?.items || []).every(i => i.deep), thumb: extra.thumb || null, ref,
      hasDeal: !!d, theirPrice: d?.theirPrice ?? null, offerMax, priceKind: d?.priceKind || null, units,
      lot: !!d && ((d.items || []).length > 1 || units > 1), cat: d ? kindOf(`${d.name} ${(d.items || []).map(x => x.name).join(' ')}`) : null,
      ...extra.more, dealRef: d
    };
    lines.push(line);
    return line;
  };

  const deals = c.status === 'done' ? (c.answer?.deals || []) : [];
  if (deals.length <= 1) {
    const d = deals[0];
    const name = d?.name || firstWords(c.input?.text) || (c.input?.files?.length ? `${c.input.files.length} file${c.input.files.length > 1 ? 's' : ''}` : 'Check');
    add('m', d, { turn: null, deal: d ? 0 : null }, c.createdAt, c.status, { name, thumb: imgOf(d?.files, null) || firstImg(null), more: { of: deals.length } });
  } else {
    deals.forEach((d, i) => add('d' + i, d, { turn: null, deal: i }, c.createdAt, c.status, { name: d.name, thumb: imgOf(d.files, null), more: { deal: i, of: deals.length, letter: d.letter } }));
  }

  turns.forEach((t, ti) => {
    if (t.brain?.status !== 'done') return;
    const td = t.brain.answer?.deals || [];
    td.forEach((d, i) => {
      // the same deal again, re-priced: the line it already has shows the new numbers and opens the new verdict
      const old = lines.find(l => l.hasDeal && sameDeal(l.dealRef, d));
      const k = td.length === 1 ? `t${ti}` : `t${ti}d${i}`;
      if (old) {
        // keep the line's key, name, pin, note and picture; take the new numbers and open the new verdict
        const fresh = add(old.k, d, { turn: ti, deal: i }, old.at, 'done', { name: old.name, thumb: old.thumb || imgOf(d.files, ti), more: {} });
        lines.pop();
        Object.assign(fresh, { deal: old.deal, of: old.of, letter: old.letter, isNew: old.isNew, fromTurn: old.fromTurn, updatedAt: t.at });
        lines[lines.indexOf(old)] = fresh;
        return;
      }
      const m = meta(k);
      add(k, d, { turn: ti, deal: i }, t.at, 'done', {
        name: d.name, thumb: imgOf(d.files, ti) || (td.length === 1 ? firstImg(ti) : null),
        more: { fromTurn: ti, letter: td.length > 1 ? d.letter : undefined, isNew: !m.seen && Date.now() - new Date(t.at) < DAY }
      });
    });
  });
  const chatN = lines.filter(l => !l.hidden && (l.hasDeal || l.k === 'm')).length;
  return lines.map(({ dealRef, ...l }) => ({ ...l, chatN }));
}
