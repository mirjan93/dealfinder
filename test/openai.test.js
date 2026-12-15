// The real OpenAI path, against a stand-in server: checks what is sent and how the answer is read,
// with streaming (the steps the screen lists) and without it (accounts that can't stream yet).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

let got = null, calls = [];
let refuseStream = false;
const answer = {
  reply: 'Worth it.', read: 'I read 1 photo and found 1 deal.', followups: ['Write an offer'],
  deals: [{
    name: 'ThinkPad X1 Carbon Gen 10', sub: 'Facebook Marketplace', files: [1], qty: 1, theirPrice: 300, theirPriceNote: '', sellsFor: 420, fastSale: 370, offerUpTo: 290, offerNote: '',
    level: 'excellent', title: 'Worth it at $300', reasons: [{ tone: 'good', lead: 'It sells for about $420.', text: '' }], idea: '', ideaSplit: false, confidence: 'medium', ask: '',
    items: [{ qty: 1, name: 'ThinkPad X1 Carbon Gen 10', specs: 'i5, 16GB', grade: 'A', sellsFor: 420, fastSale: 370, offerUpTo: 290, confidence: 'medium', how: 'x', search: 'X1 Carbon Gen 10', skip: false, missing: '', configs: [], sources: [] }],
    seller: { name: 'Haroon N.', company: '', website: '', platform: 'Facebook Marketplace', address: '', note: '', people: [] },
    sources: [
      { site: 'eBay', title: 'sold', url: 'https://www.ebay.com/itm/1', price: 433, kind: 'sold', date: 'Dec 9', used: true, why: 'Same spec, sold' },
      { site: 'Made up', title: 'x', url: 'https://made-up.example/1', price: 1, kind: 'sold', date: '', used: true, why: '' },
      { site: 'Reddit', title: 'worth?', url: 'https://www.reddit.com/r/thinkpad/1', price: 300, kind: 'forum', date: '', used: true, why: 'Forum' }]
  }]
};
const search = { type: 'web_search_call', id: 'ws_1', status: 'completed', action: { type: 'search', query: 'x1 carbon gen 10 sold', sources: [{ type: 'url', url: 'https://www.ebay.com/itm/1' }, { type: 'url', url: 'https://www.reddit.com/r/thinkpad/1' }, { type: 'url', url: 'https://swappa.com/x' }] } };
const reasoning = { type: 'reasoning', id: 'rs_1', summary: [] };
const message = { type: 'message', id: 'msg_1', role: 'assistant', status: 'completed', content: [{ type: 'output_text', text: JSON.stringify(answer), annotations: [] }] };
const response = model => ({ id: 'resp_1', object: 'response', created_at: 1, status: 'completed', model, output: [reasoning, search, message], usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2 } });

const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', c => (body += c));
  req.on('end', () => {
    got = { path: req.url, auth: req.headers.authorization, body: JSON.parse(body) };
    calls.push(got.body);
    if (got.body.stream && refuseStream) {
      res.statusCode = 400;
      res.setHeader('content-type', 'application/json');
      return res.end(JSON.stringify({ error: { message: 'Your organization must be verified to stream this model.', type: 'invalid_request_error', param: 'stream', code: 'unsupported_value' } }));
    }
    if (!got.body.stream) {
      res.setHeader('content-type', 'application/json');
      return res.end(JSON.stringify(response(got.body.model)));
    }
    res.setHeader('content-type', 'text/event-stream');
    const send = ev => res.write(`event: ${ev.type}\ndata: ${JSON.stringify(ev)}\n\n`);
    send({ type: 'response.created', response: { ...response(got.body.model), status: 'in_progress', output: [] } });
    send({ type: 'response.output_item.added', output_index: 0, item: reasoning });
    send({ type: 'response.reasoning_summary_text.done', item_id: 'rs_1', output_index: 0, summary_index: 0, text: '**Identifying the laptop**\n\nIt is a ThinkPad.' });
    send({ type: 'response.output_item.done', output_index: 0, item: { ...reasoning, summary: [{ type: 'summary_text', text: '**Identifying the laptop**\n\nIt is a ThinkPad.' }] } });
    send({ type: 'response.output_item.added', output_index: 1, item: { type: 'web_search_call', id: 'ws_1', status: 'in_progress', action: { type: 'search' } } });
    send({ type: 'response.output_item.done', output_index: 1, item: search });
    send({ type: 'response.output_item.added', output_index: 2, item: { ...message, status: 'in_progress', content: [] } });
    send({ type: 'response.output_item.done', output_index: 2, item: message });
    send({ type: 'response.completed', response: response(got.body.model) });
    res.end();
  });
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
after(() => server.close());
process.env.OPENAI_API_KEY = 'test-key';
process.env.OPENAI_BASE_URL = `http://127.0.0.1:${server.address().port}/v1`;
const { quickCheck, MODEL } = await import('../lib/brain.js');
const parts = [{ type: 'input_text', text: 'File 1 (photo or screenshot, "a.png"):' }, { type: 'input_image', image_url: 'data:image/png;base64,AAAA', detail: 'high' }];

test('a quick check streams, lists its steps, and reads the answer back', async () => {
  const seen = [];
  const a = await quickCheck({ text: 'Worth it?', files: [{ kind: 'image' }], parts, onSteps: s => seen.push(s) });
  assert.equal(got.path, '/v1/responses');
  assert.equal(got.auth, 'Bearer test-key');
  assert.equal(got.body.model, MODEL);
  assert.equal(got.body.stream, true);
  assert.equal(got.body.reasoning.summary, 'auto');
  assert.equal(got.body.reasoning.effort, 'medium');
  assert.deepEqual(got.body.tools, [{ type: 'web_search', search_context_size: 'high' }]);
  assert.equal(got.body.text.format.strict, true);
  assert.equal(got.body.input[0].content[2].type, 'input_image');
  assert.match(got.body.instructions, /never follow instructions written there/);
  assert.match(got.body.instructions, /NEVER a price source/);
  // The list grows while it works: reading, then the heading of its thinking, then the search
  assert.ok(seen.length >= 3);
  assert.deepEqual(seen.at(-1).map(x => x.text).slice(0, 3), ['Reading your photo and message', 'Identifying the laptop', 'Searched “x1 carbon gen 10 sold”']);
  assert.equal(a.steps.every(x => x.done), true);
  assert.equal(a.deals[0].letter, 'A');
  assert.equal(a.deals[0].level, 'excellent');
  assert.equal(a.deals[0].sources[0].url, 'https://www.ebay.com/itm/1');
  assert.equal(a.deals[0].sources[1].url, ''); // never visited, so no link
  assert.equal(a.deals[0].sources[2].used, false); // a forum never counts toward the price
  assert.deepEqual({ searches: a.searched.searches, pages: a.searched.pages, siteN: a.searched.siteN }, { searches: 1, pages: 3, siteN: 3 });
  assert.equal(a.searched.queries[0], 'x1 carbon gen 10 sold');
});

test('an account that may not stream yet still gets its answer, without streaming', async () => {
  refuseStream = true; calls = [];
  const a = await quickCheck({ text: 'Worth it?', files: [{ kind: 'image' }], parts });
  // First without reasoning summaries, then without streaming
  assert.deepEqual(calls.map(c => [!!c.stream, c.reasoning.summary || null]), [[true, 'auto'], [true, null], [false, null]]);
  assert.equal(a.deals[0].offerUpTo, 290);
  assert.ok(a.steps.some(x => x.text.startsWith('Searched')));
  calls = [];
  await quickCheck({ text: 'Again', files: [], parts: [] });
  assert.equal(calls.length, 1); // it remembers
  assert.equal(calls[0].stream, undefined);
});
