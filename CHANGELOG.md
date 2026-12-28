# Changelog

All notable changes to `@odatano/core-mcp` are documented in this file.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.9.1] - 2026-12-28

Needs ODATANO 2.0.0 on a direct host, as 0.9.0 does.

### Security

- `zod` 4 checks the tool inputs. zod 3 can use up the memory on oversized
  input and has no fix.
- The lockfile installs `@modelcontextprotocol/sdk` 1.32.3 and fixed versions
  of `body-parser`, `cross-spawn`, `fast-uri`, `hono`, `ip-address`,
  `proxy-addr` and `qs`.

### Changed

- `build_plutus_spend` lists `redeemerJson` as required. A call without it
  fails before it reaches ODATANO.

## [0.9.0] - 2026-12-06

Needs ODATANO 2.0.0 on a direct host.

### Added

- **`build_plutus_transaction`**: several script inputs with their own
  redeemers or reference scripts, mints under several policies, withdrawals
  and stake certificates in one transaction, outputs in the given order.
- **Read tools**: `get_transaction_confirmations`, `get_metadata_by_label`,
  `decode_plutus_data`, `get_first_activity` and `get_epoch_data_gaps`.
- **`get_usage`**: units left, validity and the last calls of an API key,
  or the grant and its admitted calls for an agent grant of a direct
  instance.
- **Paging**: `limit` and `skip` on `get_utxos`, `get_address_assets` and
  `get_transaction_metadata`; `skip` on `get_asset_history` and
  `get_address_transactions`.
- **Watching an address**: `sinceTime` and `waitMs` on
  `get_address_transactions`.
- **Build parameters**: `protectInputsJson` on `build_ada_transfer`,
  `build_mint_transaction` and `build_plutus_spend`; `outputDatumCbor` and
  `ensureMinAda` on `build_ada_transfer` and `build_multi_asset_transfer`;
  `extraOutputsJson` and a policy per mint action on
  `build_mint_transaction`.
- **`query_entity` offers all 36 chain entity sets**: the ledger state
  (`Ledger*`), the snapshots per epoch, `EpochParameters`,
  `EpochStakeDistributions`, `EpochPoolStakes` and the certificates,
  withdrawals, datums and redeemers of transactions.
- **Analytics**: `analytics_concentration` and `analytics_distribution`;
  the window `all`; the daily tables `stake` and `scriptUsers`; the
  rankings `scriptsByUsers`, `delegatedPools` and `votedDReps`.

### Changed

- **`query_entity` describes the reads the large entity sets answer**: a
  filter on an indexed field, the order of an index, a count with an `eq`
  filter. Any other read is refused with 400 `ODATANO_QUERY_NOT_INDEXED`,
  a read over the read timeout of the host with 503 `ODATANO_QUERY_TIMEOUT`.
  The sets that hold what a `get_*` read stored are named: they show a row
  only for the cache time of the host. `Assets` needs an `eq` filter on
  `unit`, `TransactionInputAssets` one on `input_txSeq`; a large set pages
  by a range on an indexed field instead of a deep `skip`.
- `get_utxos` by credential reads the UTxO set the host crawled, else Koios.
- `get_asset_history`, `get_address_transactions` and
  `get_transaction_metadata` describe the fields the host returns.
- README: the Docker example runs with Koios and a login.

### Removed

- `ODATANO_ODATA_SERVICE`: the read service is `cardano` on every 2.0.0 host.
- `get_transaction` with `includeInputsOutputs` makes one keyed read. The
  second read for hosts up to 2.0.0-rc.1 is gone.

## [0.8.0] - 2026-11-26

Needs ODATANO 2.0.0-rc.52 on a direct host.

### Changed

- **`parse_transaction_cbor` takes at most 65536 hex characters** (32 KiB),
  the limit of the host. Longer CBOR is refused before the call.
- **Mint actions with a quantity of 0 are refused** in `build_mint_transaction`
  and `build_plutus_spend`.
- **Build expiry described**: `validityEndMs` defaults to one hour ahead and
  is at most 24 hours ahead. On `build_ada_transfer` and
  `build_multi_asset_transfer` no start is set when `validityStartMs` is
  omitted; on the script builds it defaults to now - 120 s.
  `build_metadata_transaction` expires one hour after the build.
- **Status `unresolved`** in `get_signing_request` and
  `get_submission_status`, plus `signed`, `submitting` and `expired` for
  signing requests.
- `submit_signed_transaction` names the expiry refusals of the host.
- `set_collateral`, `extract_payment_key_hash` and `query_entity` on
  `Accounts` describe the current host behaviour.

## [0.7.0] - 2026-10-31

The tool set is what an API key can use. Operator tools are gone.

### Removed (breaking)

- **Worker and indexer tools**: `get_sync_status`, `get_reorg_log`,
  `get_worker_status`, `get_wallet_job_status`, `submit_wallet_job` and
  `cancel_wallet_job`, the start-up probes of `cardano-worker` and
  `cardano-indexer`, and `ODATANO_MCP_ENABLE_WALLET_JOBS`.
- **`list_builds_by_address` and `list_signing_requests`**: the API answers
  403. `get_build_details` and `get_signing_request` read by id.
- **`query_entity` covers the chain entity sets only**: the build, submission,
  signing, worker and indexer tables are no longer offered.

### Changed

- The MCP server reports the package version to the client.

## [0.6.0] - 2026-10-19

Analytics under `/odata/v4/analytics` (the gateway serves both names).

### Changed

- **The analytics URL defaults to `<ODATANO_ACCESS_URL>/odata/v4/analytics`**
  instead of `…/odata/v4/astra`. An ASTRA instance that still serves
  `/odata/v4/astra` needs `ODATANO_ANALYTICS_URL` set to that path.

## [0.5.0] - 2026-10-18

Needs ODATANO 2.0.0-rc.40 on a direct host (the gateway serves both names).

### Changed

- **The read service is `cardano`**: tools call `<prefix>/cardano` instead of
  `<prefix>/cardano-odata`. `ODATANO_ODATA_SERVICE=cardano-odata` keeps an
  older direct host working.

## [0.4.0] - 2026-09-23

### Added

- **Analytics tools over ODATANO ASTRA** (`analytics_overview`, `analytics_key_figures`,
  `analytics_daily`, `analytics_top`, `analytics_epochs`, `analytics_metrics`,
  `analytics_metric`, `analytics_series`, `analytics_compare`, `analytics_anomalies`),
  registered when the host serves ASTRA at `ODATANO_ANALYTICS_URL` (default: the gateway's `/odata/v4/astra`). Same key, one unit per read, chain pinned to
  Cardano; `analytics_compare` puts Midnight next to it.

### Changed

- **Default gateway host is `https://api.preprod.odatano.dev`** (one host per
  network; `api.odatano.dev` now only redirects there with a 307). Node drops
  the `Authorization` header on a cross-host redirect, so the old default
  would answer 401 for every call: set `ODATANO_ACCESS_URL` explicitly on
  older versions, or upgrade. The missing-key warning fires for any
  `api.<network>.odatano.dev` host.

## [0.3.0] - 2026-09-20

### Changed (breaking)

- **One connection env for both ODATANO MCP servers.** `ODATANO_ACCESS_URL`
  (default `https://api.odatano.dev`, the gateway), `ODATANO_ACCESS_KEY`
  (the `oda_…` key, or an `odat_…` grant / other bearer against a direct
  instance) and `ODATANO_ACCESS_USER` / `ODATANO_ACCESS_PASSWORD` (basic
  auth for a direct instance) replace `ODATANO_BASE_URL`, `ODATANO_TOKEN`,
  `ODATANO_USERNAME` and `ODATANO_PASSWORD`; the old names are not read
  any more. `@odatano/nightgate-mcp` 0.7.0 reads the same four, so an
  `.mcp.json` needs one key for both chains and no URL.
- **Gateway error bodies reach the agent.** The ODATANO API gateway
  answers with `{ error: "<text>", ...detail }`; the client now keeps the
  text as the message and hands the detail (`unitsLeft`, `price`, the
  `topup` hint, `products`, `validUntil`, `retryAfterSeconds` from
  `Retry-After`) through to the tool error, so a 402 says how to top up
  instead of "request failed with HTTP 402".
- **The hosted API is the documented default.** README: quick start with a
  key from api.odatano.dev first, own instance second; the startup line
  tells "operator services are closed on the gateway" (403 on the probe,
  `serviceStatus()`) from "core < 2.0 or unreachable", and warns when the
  gateway is the target and no key is set. Server version constant follows
  the package.

## [0.2.1] - 2026-09-19

### Changed

- **The ODATANO API key (`oda_…`) is the documented credential.** Set
  `ODATANO_BASE_URL=https://api.odatano.dev` and `ODATANO_TOKEN=oda_…`; the
  key goes as a plain `Authorization: Bearer` and the gateway swaps in the
  agent grant, meters the key in units and fronts both ODATANO and
  NIGHTGATE. Get one at `POST https://api.odatano.dev/keys` (x402), from a
  giveaway code, or by signing in at the console. An `odat_…` grant
  (`x-agent-token`) still works against a direct ODATANO instance. No code
  change: the client already sent a prefix-less token as a bearer; a test
  now pins that header shape.

## [0.2.0] - 2026-08-16

### Changed

- **`get_transaction` with `includeInputsOutputs` now costs one request instead
  of two.** ODATANO 2.0.0-rc.2 fixed keyed reads to honour `$expand`
  (KNOWN_ISSUES #13), so the tool reads
  `Transactions('<hash>')?$expand=inputs,outputs` directly — that single call
  indexes the transaction on a cache miss *and* returns the resolved inputs and
  outputs. Hosts up to 2.0.0-rc.1 still drop `$expand` on the keyed branch, so
  the previous collection-query path is kept as an automatic fallback.
  Both paths verified live: rc.3 answers from the keyed read, rc.1 from the
  fallback, with identical results (8 inputs / 3 outputs on the same fixture).
- **Host-version guidance.** README and badge now recommend
  `@odatano/core@2.0.0-rc.3` or newer: rc.1 drops `$expand`/`$select` on keyed
  reads, and everything before rc.3 can answer a keyed read with a row the
  query excludes (a composite key whose second value does not match, or a
  `$filter` that excludes the row, returned a sibling row with 200 instead of
  404). The first has a workaround in this server, the second does not.
  Minimum supported host is unchanged: `@odatano/core >= 1.11.0`.

### Verified

- Against the **published** `@odatano/core@2.0.0-rc.3` running as a CAP plugin
  in a fresh consumer project (Cardano preview): full live round-trip of the
  read, query, build, signing-handoff and v2.0 status tools; unknown keys come
  back as `{ found: false }` rather than a foreign row.
- Against `@odatano/core@2.0.0-rc.1` for the backward-compatibility fallback.

## [0.1.0] - 2026-08-15

Initial release. MCP server exposing ODATANO to AI agents: 36 core tools
(chain / address / asset / staking reads, generic OData `query_entity`,
unsigned transaction builds, signing handoff, verification, submit) plus 4
tools for the ODATANO 2.0 crawler and wallet worker when the host serves them,
and 2 opt-in wallet-job write tools behind `ODATANO_MCP_ENABLE_WALLET_JOBS`.
HSM signing and every Admin operation are deliberately never exposed — the
agent gets a notary, not a wallet.
