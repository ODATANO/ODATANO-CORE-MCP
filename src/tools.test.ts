import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { loadConfig } from './config.js';
import { buildServer } from './server.js';
import { QUERY_ENTITIES } from './tools/query.js';

const ADDR = 'addr_test1qqetxfc069tpemq25f954mrg2rxsr9jgvqe78hvyn9zuxxdvaqvlg96unszfywdfrjwq0m8zp0m7wjza0n2pfeep5h7qw62gd8';
const TX = '2b8216b428b5292a4b13075cf37b26434f890a4ffcce1f75da1f85d2297efe83';
const POLICY = 'a'.repeat(56);
const GRANT = '0f8fad5b-d9cb-469f-a165-70867728950e';

interface Seen { method: string; url: string; body?: unknown }
type Answer = (url: string) => unknown;

/** Runs `fn` with an MCP client on the server; every HTTP call is recorded and answered by `answer`. */
async function withTools(
  env: NodeJS.ProcessEnv,
  answer: Answer,
  fn: (call: (name: string, args?: Record<string, unknown>) => Promise<{ json: unknown; isError: boolean }>, seen: Seen[]) => Promise<void>,
): Promise<void> {
  const seen: Seen[] = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    seen.push({ method: init?.method ?? 'GET', url: String(url), body: init?.body ? JSON.parse(String(init.body)) : undefined });
    return new Response(JSON.stringify(answer(String(url))), { status: 200 });
  }) as typeof fetch;
  try {
    const server = buildServer(loadConfig(env), { analytics: true });
    const client = new Client({ name: 'unit', version: '0.0.0' });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
    await fn(async (name, args = {}) => {
      const res = await client.callTool({ name, arguments: args });
      const text = (res.content as Array<{ text: string }>)[0]?.text ?? '';
      let json: unknown = text;
      try { json = JSON.parse(text); } catch { /* plain text error */ }
      return { json, isError: res.isError === true };
    }, seen);
  } finally {
    globalThis.fetch = originalFetch;
  }
}

const LOCAL = { ODATANO_ACCESS_URL: 'http://localhost:4004', ODATANO_ACCESS_USER: 'alice' };
const READ = 'http://localhost:4004/odata/v4/cardano';

test('read tools send the paging and watch parameters of the host', async () => {
  await withTools(LOCAL, () => ({ value: [] }), async (call, seen) => {
    await call('get_utxos', { address: ADDR, limit: 10, skip: 20 });
    assert.deepEqual(seen[0], { method: 'POST', url: `${READ}/GetUTxOsByAddress`, body: { address: ADDR, limit: 10, skip: 20 } });
    await call('get_utxos', { credential: POLICY });
    assert.deepEqual(seen[1], { method: 'POST', url: `${READ}/GetUTxOsByCredential`, body: { credential: POLICY } });
    await call('get_address_transactions', { address: ADDR, sinceTime: 1791301263, waitMs: 5000 });
    assert.deepEqual(seen[2].body, { address: ADDR, limit: 20, sinceTime: '1791301263', waitMs: 5000 });
    await call('get_asset_history', { unit: POLICY, skip: 20 });
    assert.deepEqual(seen[3].body, { unit: POLICY, limit: 20, skip: 20 });
    await call('get_metadata_by_label', { label: 674, fromSlot: '140000000' });
    assert.deepEqual(seen[4], { method: 'POST', url: `${READ}/GetMetadataByLabel`, body: { label: '674', fromSlot: '140000000', limit: 50 } });
    await call('get_transaction_confirmations', { txHash: TX });
    assert.deepEqual(seen[5], { method: 'POST', url: `${READ}/GetTransactionConfirmations`, body: { txHash: TX } });
    await call('get_epoch_data_gaps', { fromEpoch: 320 });
    assert.deepEqual(seen[6].body, { fromEpoch: 320 });

    const noSince = await call('get_address_transactions', { address: ADDR, waitMs: 5000 });
    assert.equal(noSince.isError, true);
    assert.equal(seen.length, 7);
  });
});

test('get_first_activity sends only the lists it was given and keeps every item', async () => {
  const items = Array.from({ length: 60 }, (_, i) => ({ kind: 'policy', value: String(i) }));
  await withTools(LOCAL, () => ({ complete: false, items }), async (call, seen) => {
    const out = await call('get_first_activity', { policies: [POLICY] });
    assert.deepEqual(seen[0].body, { policies: [POLICY] });
    assert.equal((out.json as { items: unknown[] }).items.length, 60);
    assert.equal((await call('get_first_activity', {})).isError, true);
    assert.equal((await call('get_first_activity', { addresses: [], policies: [] })).isError, true);
    assert.equal(seen.length, 1);
  });
});

test('decode_plutus_data returns the datum as JSON, long lists whole', async () => {
  const list = { list: Array.from({ length: 80 }, (_, i) => ({ int: i })) };
  await withTools(LOCAL, () => ({ value: JSON.stringify(list) }), async (call, seen) => {
    const out = await call('decode_plutus_data', { cbor: '9f00ff' });
    assert.deepEqual(seen[0].body, { cbor: '9f00ff' });
    assert.deepEqual(out.json, { plutusData: list });
    assert.equal((await call('decode_plutus_data', { cbor: '9f0' })).isError, true);
  });
});

test('build tools pass the new parameters through, JSON as strings', async () => {
  await withTools(LOCAL, () => ({ id: GRANT, unsignedTxCbor: '84a4' }), async (call, seen) => {
    const ref = [{ txHash: TX, outputIndex: 0 }];
    await call('build_ada_transfer', {
      senderAddress: ADDR, recipientAddress: ADDR, lovelaceAmount: 1, ensureMinAda: true, outputDatumCbor: 'd87980', protectInputsJson: ref,
    });
    assert.deepEqual(seen[0].body, {
      senderAddress: ADDR, recipientAddress: ADDR, lovelaceAmount: '1', ensureMinAda: true, outputDatumCbor: 'd87980',
      protectInputsJson: JSON.stringify(ref),
    });
    const outputs = [{ address: ADDR, lovelaceAmount: '2000000' }];
    await call('build_plutus_transaction', { senderAddress: ADDR, outputsJson: outputs, withdrawalsJson: '[]' });
    assert.equal(seen[1].url, 'http://localhost:4004/odata/v4/cardano-transaction/BuildPlutusTransaction');
    assert.deepEqual(seen[1].body, { senderAddress: ADDR, outputsJson: JSON.stringify(outputs), withdrawalsJson: '[]' });
    assert.equal((await call('build_plutus_transaction', { senderAddress: ADDR })).isError, true);
    assert.equal(seen.length, 2);
  });
});

test('get_usage reads /me with an API key and the grant with an agent token', async () => {
  await withTools({ ODATANO_ACCESS_KEY: 'oda_' + 'f'.repeat(40) }, () => ({ unitsLeft: 7 }), async (call, seen) => {
    assert.deepEqual((await call('get_usage')).json, { unitsLeft: 7 });
    assert.deepEqual(seen[0], { method: 'GET', url: 'https://api.preprod.odatano.dev/me', body: undefined });
  });
  const answer: Answer = (url) => (url.includes('GetGrantStatus') ? { grantId: GRANT } : { total: 3 });
  await withTools({ ...LOCAL, ODATANO_ACCESS_KEY: 'odat_abc' }, answer, async (call, seen) => {
    const out = await call('get_usage', { since: '2026-11-01T00:00:00Z' });
    assert.deepEqual(out.json, { grant: { grantId: GRANT }, usage: { total: 3 } });
    assert.equal(seen[0].url, 'http://localhost:4004/odata/v4/cardano-agent/GetGrantStatus()');
    assert.equal(seen[1].url, `http://localhost:4004/odata/v4/cardano-agent/GetGrantUsage(grantId=${GRANT},since=2026-11-01T00:00:00Z,until=null)`);
  });
  await withTools(LOCAL, () => ({}), async (call, seen) => {
    assert.equal((await call('get_usage')).isError, true);
    assert.equal(seen.length, 0);
  });
});

test('analytics tools read the views and functions of the Cardano chain', async () => {
  const bins = Array.from({ length: 70 }, (_, i) => ({ lo: i, hi: i + 1, count: 1, share: 0 }));
  await withTools({ ODATANO_ACCESS_KEY: 'oda_' + 'f'.repeat(40) }, () => ({ value: [], bins }), async (call, seen) => {
    const base = 'https://api.preprod.odatano.dev/odata/v4/analytics';
    await call('analytics_top', { ranking: 'delegatedPools', window: '7d', limit: 3 });
    assert.equal(seen[0].url, `${base}/TopDelegatedPools?$filter=${encodeURIComponent("chain eq 'cardano' and window eq '7d' and rank le 3")}&$orderby=rank`);
    await call('analytics_concentration', { ranking: 'pools' });
    assert.equal(seen[1].url, `${base}/getConcentration(chain='cardano',dimension='pool',metric='stake.live',by='sum',window='epoch')`);
    const dist = await call('analytics_distribution', { metric: 'fees.paid', window: 'all' });
    assert.equal(seen[2].url, `${base}/getDistribution(chain='cardano',metric='fees.paid',window='all')`);
    assert.equal((dist.json as { bins: unknown[] }).bins.length, 70);
    await call('analytics_daily', { topic: 'stake', days: 2 });
    assert.match(seen[3].url, /\/StakeDaily\?/);
  });
});

test('query_entity offers every chain entity set of the read service and no table of the write flow', () => {
  assert.equal(QUERY_ENTITIES.length, 36);
  assert.equal(new Set(QUERY_ENTITIES).size, 36);
  for (const closed of ['TransactionBuilds', 'SigningRequests', 'TransactionSubmissions']) {
    assert.ok(!(QUERY_ENTITIES as readonly string[]).includes(closed));
  }
});
