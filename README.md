<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://cdn.jsdelivr.net/npm/@odatano/brand@1/logos/odatano-mcp-logo-on-dark.svg">
    <img src="https://cdn.jsdelivr.net/npm/@odatano/brand@1/logos/odatano-mcp-logo.svg" alt="ODATANO MCP" height="84">
  </picture>
</p>

# @odatano/core-mcp

[![npm](https://img.shields.io/npm/v/@odatano/core-mcp)](https://www.npmjs.com/package/@odatano/core-mcp)
[![npm downloads](https://img.shields.io/npm/dt/@odatano/core-mcp?logo=npm&label=downloads&color=blue)](https://www.npmjs.com/package/@odatano/core-mcp)
[![ODATANO](https://img.shields.io/badge/ODATANO-%3E%3D%202.0.0-0C5ECF)](https://www.npmjs.com/package/@odatano/core)
[![MCP](https://img.shields.io/badge/MCP-server-2ea44f)](https://modelcontextprotocol.io/)
[![Node](https://img.shields.io/badge/node-%3E%3D%2020-brightgreen?logo=node.js)](https://nodejs.org/)
[![License](https://img.shields.io/badge/license-Apache--2.0-yellow)](LICENSE)

MCP server for Cardano. Reads the chain: blocks, transactions, addresses,
UTxOs, native assets, stake pools and governance, and queries the index with
OData filters. Analytics over the whole chain: fees, activity, top tokens,
policies, addresses and scripts, epoch stake, concentration and anomalies.
Builds DeFi transactions: ADA and token transfers, mints and burns, locks at
script addresses, Plutus V3 spends and multi-script transactions with
withdrawals and stake certificates. The chain is read through the
[ODATANO API](https://api.preprod.odatano.dev): no node, no indexer.

Every build comes back **unsigned**. The agent never holds a key: the
signature comes from the user's wallet, a hardware wallet or `cardano-cli`.
This server then verifies it, submits the transaction and tracks it until
it is confirmed. Sibling of
[NIGHTGATE-MCP](https://github.com/ODATANO/NIGHTGATE-MCP) (Midnight).

## Quick start: the hosted API

The usual way to run this server is against the hosted ODATANO API
at [api.preprod.odatano.dev](https://api.preprod.odatano.dev): no node and
no plugin. Reads and analytics need only the key; sending a transaction
needs a wallet that signs it. One `oda_…` key covers Cardano (this server)
and Midnight (`@odatano/nightgate-mcp`).

1. Get a key at [api.preprod.odatano.dev](https://api.preprod.odatano.dev): sign in with a
   Cardano wallet (the first key comes with free calls), redeem a giveaway
   code, or buy a pack with tADA over x402 (`POST /keys`). The console shows
   the key once, together with a ready `.mcp.json`.
2. Put the key in your MCP client's config:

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

   or, with Claude Code: `claude mcp add odatano --env ODATANO_ACCESS_KEY=oda_... -- npx -y @odatano/core-mcp`

3. That is all: the gateway is the default URL. It sends the key as
   `Authorization: Bearer`, swaps in the agent grant underneath and meters
   the key per call (metadata and lookups of the service documents are free).
   The hosted ODATANO runs on Cardano **preprod** today.

The catalogue is the 41 tools below plus 12 analytics tools. A 402 from
the gateway (units exhausted) reaches the agent with the top-up hint;
`get_usage` shows what the key has left.

## Requirements

- Node.js >= 20 (`npx` fetches the server, nothing to install)

## Run your own instance (optional)

Point `ODATANO_ACCESS_URL` at any ODATANO host app instead of the gateway.
It needs `@odatano/core` **2.0.0 or newer**. Every build expires, by
default one hour after the build and at most 24 hours ahead.

The analytics tools need an ODATANO ASTRA instance. It runs as its own app
on its own port. Set `ODATANO_ANALYTICS_URL` to it, or leave it unset and
the server starts without the `analytics_*` tools.

The fastest way is the official Docker image (published from the ODATANO
repo on every release; details in its `docs/guides/DOCKER_DEPLOYMENT.md`):

```bash
docker run -d --name odatano -p 127.0.0.1:4004:4004 -v odatano-data:/data \
  -e ODATANO_HTTP_PASSWORD=choose-a-password \
  -e NETWORK=preview -e BACKENDS=koios \
  ghcr.io/odatano/odatano:<version>
```

The image answers with HTTP basic auth, user `odatano`:

```bash
ODATANO_ACCESS_URL=http://localhost:4004
ODATANO_ACCESS_USER=odatano
ODATANO_ACCESS_PASSWORD=choose-a-password
```

Alternatively any CAP app using the `@odatano/core` plugin works
(`npm i @odatano/core @cap-js/sqlite`, add `cds.requires.odatano-core`,
`cds watch`), e.g. the ODATANO repo itself. Then:

```bash
ODATANO_ACCESS_URL=http://localhost:4004
ODATANO_ACCESS_USER=alice            # CAP mocked auth, or an odat_… agent grant as ODATANO_ACCESS_KEY
```

## Development setup

```bash
npm install
npm run build
npm test
```

Configuration is environment-driven (the same variables in an MCP client's `env` block):

| Variable | Default | Purpose |
|---|---|---|
| `ODATANO_ACCESS_URL` | `https://api.preprod.odatano.dev` | The ODATANO API, or a direct ODATANO host app (`http://localhost:4004` for `cds watch`) |
| `ODATANO_ACCESS_KEY` | unset | **The credential: an ODATANO API key `oda_…`** (sent as `Authorization: Bearer`; buy one at `POST https://api.preprod.odatano.dev/keys`, redeem a code, or sign in at the console). The same variable configures `@odatano/nightgate-mcp`. Against a direct ODATANO instance an `odat_…` agent-grant token (sent as `x-agent-token`) or any other bearer (XSUAA / `auth: jwt`) goes here too |
| `ODATANO_ACCESS_USER` / `ODATANO_ACCESS_PASSWORD` | unset | Basic auth against a direct instance, operator or CAP mocked/dev auth (e.g. `alice`); not for agents |
| `ODATANO_SERVICE_PREFIX` | `/odata/v4` | Prefix before `cardano`, `cardano-transaction`, `cardano-sign`, `cardano-agent` |
| `ODATANO_ANALYTICS_URL` | `<ODATANO_ACCESS_URL>/odata/v4/analytics` | Absolute URL of ODATANO ASTRA (analytics). Nothing to set through the gateway; for an own deployment the URL of your ASTRA instance, which is its own app on its own port. The `analytics_*` tools register when it answers |
| `ODATANO_TIMEOUT_MS` | `30000` | Per-request timeout |
| `ODATANO_MCP_MAX_ROWS` | `50` | Default `$top` for `query_entity` and cap on arrays in tool output |

At startup the server probes `<ODATANO_ANALYTICS_URL>/$metadata`; the
analytics tools register only when it answers.

## Tools

### Read (`CardanoODataService`)

| Tool | What it does |
|---|---|
| `get_network_info` | Host network (mainnet / preview / preprod), tip, backend health — call first |
| `get_latest_block` / `get_block` | Latest block / block by hash |
| `get_epoch` | Epoch by number, or the current one |
| `get_protocol_parameters` | Ledger protocol parameters (fees, min-UTxO, cost models, …) |
| `get_transaction` | Transaction by hash, optionally with resolved inputs/outputs |
| `get_transaction_confirmations` | Blocks on top of a transaction; 0 while it is not on chain |
| `get_transaction_metadata` / `get_metadata_by_label` | Metadata entries of one transaction (CIP-20, label-1447, CIP-25, …) / stored metadata of one label in chain order |
| `parse_transaction_cbor` / `decode_plutus_data` | Decode signed/unsigned transaction CBOR / a datum or redeemer into PlutusData JSON — pure, no network |
| `get_address` / `get_utxos` / `get_address_assets` / `get_address_transactions` | Address balance, UTxOs (by address or payment credential), assets, recent txs; `sinceTime` and `waitMs` watch an address |
| `get_asset_info` / `get_asset_history` | Native asset supply + CIP-25/26 metadata, mint/burn history |
| `get_account` / `get_pool` / `get_drep` | Stake account, stake pool, governance DRep |
| `get_first_activity` | First transaction of each address and policy in the crawled chain, with a point to start a chain sync from |
| `get_epoch_data_gaps` | Epochs of a range without stored parameters or stake distribution |
| `query_entity` | Generic OData query (`$filter/$select/$expand/$orderby/$top/$skip/$count`) over the 36 chain entity sets: what the reads stored, plus the blocks, transactions, ledger state and epoch snapshots the host crawled |

Lookups return `{ found: false }` as a clean negative instead of an error.
The list reads page with `limit` and `skip`.

The entity sets that grow with the chain answer only a read an index
serves: `$filter` on an indexed field, `$orderby` in index order or after
an `eq` filter, `$count` with an `eq` filter, no functions such as
`contains`. Any other read is refused with 400 `ODATANO_QUERY_NOT_INDEXED`;
the message names the fields a filter can start with. A read that runs
longer than the read timeout of the host is cancelled with 503
`ODATANO_QUERY_TIMEOUT`. A deep `skip` runs into that timeout: page a
large set by a range on an indexed field, such as
`txSeq ge … and txSeq lt …` on `Transactions`.

`NetworkInformation`, `Pools`, `Dreps`, `Assets`, `Addresses`,
`AddressAssets`, `AddressUTxOs`, `UTxOAssets` and `Accounts` hold what a
`get_*` read stored and show a row only for the cache time of the host
after that read. They do not list the chain. `Assets` needs an `eq` filter
on `unit`; `get_asset_info` fetches a unit the host has not stored yet.
`TransactionInputAssets` needs an `eq` filter on `input_txSeq`.

### Build — unsigned (`CardanoTransactionService`)

| Tool | What it does |
|---|---|
| `build_ada_transfer` | ADA transfer, optional assets / inline datum (JSON or CBOR) / lock at script address / CIP-33 ref script; `ensureMinAda` raises the amount to the min-ADA |
| `build_metadata_transaction` | Transfer carrying transaction metadata (anchoring) |
| `build_multi_asset_transfer` | Native assets + ADA to one recipient |
| `build_mint_transaction` | Mint / burn under one or several Plutus V3 policies (params, required signers, ref inputs, extra outputs, metadata, `__INPUT_IDX__` placeholders) |
| `build_plutus_spend` | Spend a script UTxO: validator + redeemer, continuing datum, extra outputs, combined mint |
| `build_plutus_transaction` | Several script inputs with their own redeemers or reference scripts, mints, withdrawals and stake certificates in one transaction, outputs in the given order |
| `set_collateral` | Ensure an ADA-only collateral UTxO exists (self-send build if not) |
| `get_build_details` | Re-fetch a build by id |
| `derive_script_address` / `extract_payment_key_hash` | Pure utilities |

Every build returns `{ id, unsignedTxCbor, fee, ttl, … }` — **nothing is signed or submitted**.
The build expires at `ttl`, one hour ahead unless `validityEndMs` sets it, at most 24 hours.
`protectInputsJson` keeps UTxOs of the sender out of coin selection and collateral.

### Sign handoff, verify, submit (`CardanoSignService` / `CardanoTransactionService`)

| Tool | What it does |
|---|---|
| `create_signing_request` | Build → signing request with instructions + `cardano-cli` command for the human / wallet |
| `get_signing_request` | State by id: `pending → verified → submitted`, or `expired`, `failed`, `unresolved` |
| `verify_signature` | Check a signed CBOR against its request (required signers, fee payer) — no submit |
| `verify_data_signature` | CIP-30 `signData` (COSE_Sign1) verification for wallet login / consent |
| `submit_signed_transaction` | Submit already-signed CBOR (by `buildId`, or raw + `network`); duplicate → `alreadySubmitted: true` |
| `submit_verified_transaction` | Verify + submit for a signing request (`deferSubmit` supported) |
| `get_submission_status` | Submission state `pending → submitted → confirmed`, or `failed`, `unresolved`; `refresh` re-checks the chain |

### Key (`/me` on the API, `CardanoAgentService` on a direct instance)

| Tool | What it does |
|---|---|
| `get_usage` | Units left, validity and the last calls of an `oda_…` key, free; or the grant and its admitted calls for an `odat_…` agent grant |

### Analytics (ODATANO ASTRA, registered when the host serves it)

Aggregates over the Cardano index, one unit per read, same key. Every tool pins the chain; the
Midnight server carries the tools of its chain.

| Tool | What it does |
|---|---|
| `analytics_overview` | Network, tip, both lags, blocks and transactions of the last hour with change, fees of the last 24 h (total, median, p95), average block time |
| `analytics_key_figures` | Every chain-wide metric over one window (`1h`, `24h`, `7d`, `14d`, `30d`, `all`): value, previous window, change in % |
| `analytics_daily` | One row per UTC day: `blocks`, `transactions`, `fees`, `tokens`, `stake` or `scriptUsers`, newest first |
| `analytics_top` | Rankings: `tokens`, `policies`, `addresses`, `scripts`, `scriptsByUsers`, `blockProducers`, `delegatedPools`, `votedDReps` over a window; `pools`, `dreps` from the newest epoch snapshot |
| `analytics_concentration` | How unevenly a ranking is spread: Gini, Nakamoto coefficient, share of the largest 1, 10 and 100 |
| `analytics_epochs` | Pools, live stake, active DReps and voting power per epoch |
| `analytics_metrics` | The metric catalogue: ids, kinds, units, descriptions |
| `analytics_metric` / `analytics_series` | One metric over a window (value, previous, change, percentiles) / as a time series in the window's resolution |
| `analytics_distribution` | The histogram of a distribution metric over a window |
| `analytics_compare` | The same metric for Cardano and Midnight side by side |
| `analytics_anomalies` | Days far from their own baseline, in standard deviations, with every number the verdict rests on |

## Errors

Upstream OData errors are returned as tool errors with
`{ httpStatus, code, message }` (`ODATANO_INVALID_INPUT`, `ODATANO_NOT_FOUND`,
`ODATANO_QUERY_NOT_INDEXED`, `ODATANO_QUERY_TIMEOUT`,
`ODATANO_INSUFFICIENT_FUNDS`, `ODATANO_TX_VALIDATION_FAILED`,
`ODATANO_TX_ALREADY_SUBMITTED`,
`ODATANO_PROVIDER_UNAVAILABLE`, `ODATANO_PROVIDER_RATE_LIMITED`, …) so the
agent can react (401 → credentials, 429 → back off, 400 → fix arguments).
`failed` means the transaction can never land. `unresolved` means it can no
longer land and the chain does not show whether it did: the agent does not
send it again, an operator settles it.
Long arrays are capped at `ODATANO_MCP_MAX_ROWS` and large CBOR blobs nested
in results are elided (the tools whose job is returning CBOR keep it).

## Integration check

```bash
npm run integration
```

Runs an in-memory MCP client against the server: asserts the tool sets per
capability, schemas, and that invalid arguments are rejected before any HTTP
call. Optional live round-trip against an own preview host (the fixtures
are preview data; reads only, add `ODATANO_TEST_BUILD=1` for one unsigned
build that is parsed, never submitted). Override the fixtures with
`ODATANO_TEST_TX`, `ODATANO_TEST_ADDRESS`, `ODATANO_TEST_BLOCK` and
`ODATANO_TEST_POOL`:

```bash
ODATANO_LIVE=1 ODATANO_ACCESS_URL=http://localhost:4004 ODATANO_ACCESS_USER=alice \
npm run integration
```

Unit tests: `npm test`.

## License

Apache-2.0
