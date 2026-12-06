<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://cdn.jsdelivr.net/npm/@odatano/brand@1/logos/odatano-logo-on-dark.svg">
    <img src="https://cdn.jsdelivr.net/npm/@odatano/brand@1/logos/odatano-logo.svg" alt="ODATANO" height="84">
  </picture>
</p>

# @odatano/core-mcp

[![npm](https://img.shields.io/npm/v/@odatano/core-mcp)](https://www.npmjs.com/package/@odatano/core-mcp)
[![npm downloads](https://img.shields.io/npm/dt/@odatano/core-mcp?logo=npm&label=downloads&color=blue)](https://www.npmjs.com/package/@odatano/core-mcp)
[![ODATANO](https://img.shields.io/badge/ODATANO-%3E%3D%202.0.0-0C5ECF)](https://www.npmjs.com/package/@odatano/core)
[![MCP](https://img.shields.io/badge/MCP-server-2ea44f)](https://modelcontextprotocol.io/)
[![Node](https://img.shields.io/badge/node-%3E%3D%2020-brightgreen?logo=node.js)](https://nodejs.org/)
[![License](https://img.shields.io/badge/license-Apache--2.0-yellow)](LICENSE)

MCP server for Cardano on top of the [ODATANO API](https://api.preprod.odatano.dev).
No node, no indexer.

- **Read** blocks, transactions, addresses, UTxOs, native assets, pools and
  governance, and query the index with OData filters.
- **Analyse** the whole chain: fees, activity, rankings, epoch stake,
  concentration and anomalies.
- **Build** DeFi transactions: transfers, mints and burns, script locks,
  Plutus V3 spends and multi-script transactions with withdrawals and stake
  certificates.

Every build comes back **unsigned**. The agent never holds a key: the user's
wallet, a hardware wallet or `cardano-cli` signs. The server verifies the
signature, submits the transaction and tracks it until it is confirmed.

Sibling of [NIGHTGATE-MCP](https://github.com/ODATANO/NIGHTGATE-MCP) (Midnight).

## Quick start

Needs Node.js 20 or newer.

1. Get a key at [api.preprod.odatano.dev](https://api.preprod.odatano.dev):
   sign in with a Cardano wallet (the first key comes with free calls),
   redeem a code, or buy a pack with tADA over x402 (`POST /keys`). The
   console shows the key once, with a ready `.mcp.json`.
2. Add the server to your MCP client:

   ```json
   {
     "mcpServers": {
       "odatano": {
         "command": "npx",
         "args": ["-y", "@odatano/core-mcp"],
         "env": { "ODATANO_ACCESS_KEY": "oda_..." }
       }
     }
   }
   ```

   With Claude Code: `claude mcp add odatano --env ODATANO_ACCESS_KEY=oda_... -- npx -y @odatano/core-mcp`

The hosted API runs on Cardano **preprod** and meters the key per call. One
`oda_…` key also works for `@odatano/nightgate-mcp`. A 402 means the units
are used up; `get_usage` shows what is left.

## Own instance

Point `ODATANO_ACCESS_URL` at an ODATANO host app with `@odatano/core`
2.0.0 or newer, for example the Docker image of the ODATANO repo:

```bash
docker run -d --name odatano -p 127.0.0.1:4004:4004 -v odatano-data:/data \
  -e ODATANO_HTTP_PASSWORD=choose-a-password \
  -e NETWORK=preview -e BACKENDS=koios \
  ghcr.io/odatano/odatano:<version>
```

```bash
ODATANO_ACCESS_URL=http://localhost:4004
ODATANO_ACCESS_USER=odatano
ODATANO_ACCESS_PASSWORD=choose-a-password
```

Any CAP app with the `@odatano/core` plugin works as well. Log in with a
CAP mocked user such as `alice`, or put an `odat_…` agent grant in
`ODATANO_ACCESS_KEY`.

The analytics tools need ODATANO ASTRA, a separate app on its own port. Set
`ODATANO_ANALYTICS_URL` to it. Without it the server starts without the
`analytics_*` tools.

## Configuration

| Variable | Default | Purpose |
|---|---|---|
| `ODATANO_ACCESS_URL` | `https://api.preprod.odatano.dev` | The ODATANO API or a direct host app |
| `ODATANO_ACCESS_KEY` | unset | API key `oda_…`; on a direct host an `odat_…` agent grant or another bearer token |
| `ODATANO_ACCESS_USER`, `ODATANO_ACCESS_PASSWORD` | unset | Basic auth on a direct host; not for agents |
| `ODATANO_SERVICE_PREFIX` | `/odata/v4` | Path before the service names |
| `ODATANO_ANALYTICS_URL` | `<ODATANO_ACCESS_URL>/odata/v4/analytics` | Analytics service; its tools register when its `$metadata` answers |
| `ODATANO_TIMEOUT_MS` | `30000` | Timeout per request |
| `ODATANO_MCP_MAX_ROWS` | `50` | Default `$top` of `query_entity` and cap on arrays in tool output |

## Tools

41 tools, plus 12 analytics tools when the host serves analytics.

### Read

| Tool | What it does |
|---|---|
| `get_network_info` | Network, tip and backend health; call first |
| `get_latest_block`, `get_block`, `get_epoch` | Blocks and epochs |
| `get_protocol_parameters` | Ledger protocol parameters |
| `get_transaction`, `get_transaction_confirmations` | Transaction by hash, with inputs and outputs; blocks on top of it |
| `get_transaction_metadata`, `get_metadata_by_label` | Metadata of one transaction; stored metadata of one label |
| `parse_transaction_cbor`, `decode_plutus_data` | Decode transaction CBOR, datums and redeemers; no network |
| `get_address`, `get_utxos`, `get_address_assets`, `get_address_transactions` | Balance, UTxOs, assets and transactions; `sinceTime` and `waitMs` watch an address |
| `get_asset_info`, `get_asset_history` | Supply, CIP-25/26 metadata, mint and burn history |
| `get_account`, `get_pool`, `get_drep` | Stake account, stake pool, DRep |
| `get_first_activity`, `get_epoch_data_gaps` | First transaction of addresses and policies; epochs without stored data |
| `query_entity` | OData query over the 36 chain entity sets |
| `get_usage` | Units left and last calls of the key, or the agent grant and its calls |

Lookups answer `{ found: false }` instead of an error. List reads page with
`limit` and `skip`.

On a large entity set `query_entity` answers only reads an index serves: a
filter on an indexed field, index order, `$count` with an `eq` filter.
Other reads get 400 `ODATANO_QUERY_NOT_INDEXED`. A read over the read
timeout of the host gets 503 `ODATANO_QUERY_TIMEOUT`. Page by a range on an
indexed field, not by a deep `skip`. Sets such as `Addresses`, `Pools` and
`Assets` hold only what a `get_*` read stored, for the cache time of the host.

### Build (unsigned)

| Tool | What it does |
|---|---|
| `build_ada_transfer` | ADA, optional assets, inline datum, script lock, CIP-33 reference script |
| `build_multi_asset_transfer` | Native assets and ADA to one recipient |
| `build_metadata_transaction` | Transfer with transaction metadata |
| `build_mint_transaction` | Mint or burn under one or several Plutus V3 policies |
| `build_plutus_spend` | Spend a script UTxO with validator and redeemer |
| `build_plutus_transaction` | Several script inputs, mints, withdrawals and stake certificates in one transaction |
| `set_collateral` | Make sure an ADA-only collateral UTxO exists |
| `get_build_details` | A build by id |
| `derive_script_address`, `extract_payment_key_hash` | Offline helpers |

A build returns `{ id, unsignedTxCbor, fee, ttl, … }`. It expires after one
hour, or at `validityEndMs`, at most 24 hours ahead.

### Sign and submit

| Tool | What it does |
|---|---|
| `create_signing_request` | Signing request with instructions and a `cardano-cli` command |
| `get_signing_request` | `pending → verified → submitted`, or `expired`, `failed`, `unresolved` |
| `verify_signature` | Check a signed transaction against its request, no submit |
| `verify_data_signature` | Verify a CIP-30 `signData` signature |
| `submit_signed_transaction` | Submit signed CBOR; a duplicate answers `alreadySubmitted: true` |
| `submit_verified_transaction` | Verify and submit for a signing request |
| `get_submission_status` | `pending → submitted → confirmed`, or `failed`, `unresolved` |

`failed`: the transaction can never land. `unresolved`: it can no longer
land and the chain does not show whether it did. Do not send it again; an
operator settles it.

### Analytics

One unit per read, same key.

| Tool | What it does |
|---|---|
| `analytics_overview` | Tip, lags, blocks and transactions of the last hour, fees of 24 hours, block time |
| `analytics_key_figures` | All metrics over a window (`1h` to `30d`, or `all`) with change |
| `analytics_daily` | One row per UTC day: blocks, transactions, fees, tokens, stake or script users |
| `analytics_top` | Rankings of tokens, policies, addresses, scripts, block producers, pools and DReps |
| `analytics_concentration` | Gini, Nakamoto coefficient, share of the largest 1, 10 and 100 |
| `analytics_epochs` | Pools, live stake, DReps and voting power per epoch |
| `analytics_metrics`, `analytics_metric`, `analytics_series` | Metric catalogue, one metric over a window, one metric as a time series |
| `analytics_distribution` | Histogram of a distribution metric |
| `analytics_compare` | One metric for Cardano and Midnight side by side |
| `analytics_anomalies` | Days far from their baseline, with the numbers behind it |

## Errors

Host errors come back as tool errors `{ httpStatus, code, message }`, such
as `ODATANO_INVALID_INPUT`, `ODATANO_NOT_FOUND`, `ODATANO_INSUFFICIENT_FUNDS`,
`ODATANO_TX_VALIDATION_FAILED` or `ODATANO_PROVIDER_RATE_LIMITED`. 401 means
credentials, 429 back off, 400 fix the arguments. Long arrays are capped at
`ODATANO_MCP_MAX_ROWS`. Large CBOR inside results is left out, except in
tools that exist to return it.

## Development

```bash
npm install
npm run build
npm test
npm run integration
```

`npm run integration` runs an in-memory MCP client: tool sets, schemas, and
invalid arguments refused before any HTTP call. A live run reads from an own
preview host; `ODATANO_TEST_BUILD=1` adds one unsigned build.
`ODATANO_TEST_TX`, `ODATANO_TEST_ADDRESS`, `ODATANO_TEST_BLOCK` and
`ODATANO_TEST_POOL` replace the preview fixtures.

```bash
ODATANO_LIVE=1 ODATANO_ACCESS_URL=http://localhost:4004 ODATANO_ACCESS_USER=alice \
npm run integration
```

## License

Apache-2.0
