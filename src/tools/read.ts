import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  amount, assetUnit, bech32Address, clampedInt, drepId, hex56, hex64, hexString, poolId, stakeAddress,
} from '../schemas.js';
import { makeRunner, type ToolContext } from './shared.js';

/**
 * Read tools over CardanoODataService. All upstream operations are OData
 * actions (POST); each fetches from the configured backends on a cache miss
 * and UPSERTs into the ODATANO indexer, so repeated calls are cheap.
 * Lookups return `{ found: false }` on 404 instead of an error.
 */
export function registerReadTools(server: McpServer, ctx: ToolContext): void {
  const { client, config } = ctx;
  const run = makeRunner(ctx);

  const paging = {
    limit: z.number().int().min(1).max(5000).optional().describe('Max rows from the host (1-5000, default 1000)'),
    skip: z.number().int().nonnegative().optional().describe('Rows to skip (default 0)'),
  };
  const PAGE_HINT = ` Page with limit and skip; the output holds at most ${config.maxRows} rows.`;

  // ── Chain & network ────────────────────────────────────────────────

  server.registerTool(
    'get_network_info',
    {
      description:
        'Network summary of the ODATANO host: configured Cardano network (mainnet / preview / preprod), ' +
        'current tip (block, slot, epoch) and backend health. Call once before submitting anything so ' +
        'you know which network the host talks to.',
      inputSchema: {},
    },
    run(async () => client.callAction('odata', 'GetNetworkInformation')),
  );

  server.registerTool(
    'get_latest_block',
    {
      description: 'The most recent Cardano block seen by the host (hash, height, slot, epoch, time, tx count).',
      inputSchema: {},
    },
    run(async () => client.callAction('odata', 'GetLatestBlock')),
  );

  server.registerTool(
    'get_block',
    {
      description: 'Block details by block hash. Returns found:false (not an error) when the block is unknown.',
      inputSchema: {
        hash: hex64('hash').describe('Block hash (blake2b-256, 64 hex)'),
      },
    },
    run(async (args) => client.callAction('odata', 'GetBlockByHash', { hash: args.hash }), {
      notFoundAs: (args) => ({ hash: args.hash }),
    }),
  );

  server.registerTool(
    'get_epoch',
    {
      description:
        'Epoch details (start/end time, block and tx counts, output, fees, active stake). ' +
        'Omit epochNumber for the current epoch.',
      inputSchema: {
        epochNumber: z.number().int().nonnegative().optional().describe('Epoch number; omit for the latest epoch'),
      },
    },
    run(async (args) =>
      args.epochNumber === undefined
        ? client.callAction('odata', 'GetLatestEpoch')
        : client.callAction('odata', 'GetEpochByNumber', { epochNumber: args.epochNumber }),
    { notFoundAs: (args) => ({ epochNumber: args.epochNumber }) }),
  );

  server.registerTool(
    'get_protocol_parameters',
    {
      description:
        'Current ledger protocol parameters (min fee coefficients, min UTxO / coinsPerUtxoByte, max tx size, ' +
        'Plutus cost models, collateral percentage, ...). Use when reasoning about fees, min-ADA or script budgets.',
      inputSchema: {},
    },
    run(async () => client.callAction('odata', 'GetLedgerProtocolParameters')),
  );

  server.registerTool(
    'get_transaction',
    {
      description:
        'Transaction by hash: block, slot, fee, size, deposit, validity, asset movements. ' +
        'Set includeInputsOutputs to also return the resolved inputs and outputs (addresses, lovelace, assets, datums). ' +
        'Returns found:false when the transaction is unknown to all backends.',
      inputSchema: {
        hash: hex64('hash').describe('Transaction hash (64 hex)'),
        includeInputsOutputs: z.boolean().optional()
          .describe('Also return inputs and outputs (one extra request); default false'),
      },
    },
    run(async (args) => {
      if (!args.includeInputsOutputs) {
        return client.callAction('odata', 'GetTransactionByHash', { hash: args.hash });
      }
      // The keyed read fetches a missing transaction from the backends.
      return client.readEntity('odata', 'Transactions', args.hash, 'inputs,outputs');
    }, { notFoundAs: (args) => ({ hash: args.hash }) }),
  );

  server.registerTool(
    'get_transaction_confirmations',
    {
      description:
        'Confirmations of a transaction: the number of blocks on top of it, its own block included, with ' +
        'blockHeight and tipHeight. 0 with null heights while the transaction is not on chain (not an error). ' +
        'Use it to wait for depth after a submit.',
      inputSchema: {
        txHash: hex64('txHash').describe('Transaction hash (64 hex)'),
      },
    },
    run(async (args) => client.callAction('odata', 'GetTransactionConfirmations', { txHash: args.txHash })),
  );

  server.registerTool(
    'get_transaction_metadata',
    {
      description:
        'On-chain metadata of a transaction as a list of { label, payload } entries, payload being JSON text ' +
        '(CIP-20 messages, label-1447 financial anchors, CIP-25 NFT metadata, ...). Empty list when the tx ' +
        'carries none.' + PAGE_HINT,
      inputSchema: {
        txHash: hex64('txHash').describe('Transaction hash (64 hex)'),
        ...paging,
      },
    },
    run(async (args) =>
      client.callAction('odata', 'GetMetadataByTxHash', { txHash: args.txHash, limit: args.limit, skip: args.skip }),
    { notFoundAs: (args) => ({ txHash: args.txHash }) }),
  );

  server.registerTool(
    'get_metadata_by_label',
    {
      description:
        'Stored transaction metadata of one label in chain order, oldest first: label, payload (JSON text), ' +
        'tx_hash and txSeq (slot * 65536 + txIndex). Labels: 674 CIP-20 messages, 721 CIP-25 NFT metadata, ' +
        '1447 financial anchors. Covers the transactions the host crawled or read earlier; no backend is ' +
        'asked. Read on from a slot with fromSlot or page with skip; a full page means more may follow.',
      inputSchema: {
        label: amount('label').describe('Metadata label, an unsigned integer (decimal string or number)'),
        fromSlot: amount('fromSlot').optional().describe('Only transactions in this slot or later (default 0)'),
        limit: z.number().int().min(1).max(1000).optional()
          .describe(`Max rows (1-1000, default ${Math.min(config.maxRows, 1000)})`),
        skip: z.number().int().nonnegative().optional().describe('Rows to skip (default 0)'),
      },
    },
    run(async (args) => client.callAction('odata', 'GetMetadataByLabel', {
      label: args.label,
      fromSlot: args.fromSlot,
      limit: args.limit ?? Math.min(config.maxRows, 1000),
      skip: args.skip,
    })),
  );

  server.registerTool(
    'parse_transaction_cbor',
    {
      description:
        'Decode hex transaction CBOR (signed or unsigned) into structured fields: inputs, outputs, fee, ' +
        'validity interval, mint, metadata, required signers, witness summary. Pure function - no network, ' +
        'no DB write. Use it to inspect an unsigned build before asking a human to sign, or to check a ' +
        'signed CBOR before submitting. At most 65536 hex characters (32 KiB).',
      inputSchema: {
        cbor: hexString('cbor', 65536).describe('Hex-encoded transaction CBOR'),
      },
    },
    run(async (args) => client.callAction('odata', 'ParseTransactionCbor', { cbor: args.cbor }), { keepCbor: true }),
  );

  server.registerTool(
    'decode_plutus_data',
    {
      description:
        'Decode PlutusData CBOR hex (an inline datum, a witness datum, a redeemer) into PlutusData JSON ' +
        '(DetailedSchema: constructor/fields, int, bytes, list, map), the form the build tools take as datum ' +
        'and redeemer. Integers beyond 2^53 come back as decimal strings. Pure function - no network, no DB ' +
        'write. At most 65536 hex characters (32 KiB).',
      inputSchema: {
        cbor: hexString('cbor', 65536).describe('Hex-encoded PlutusData CBOR'),
      },
    },
    run(async (args) => {
      const out = (await client.callAction('odata', 'DecodePlutusData', { cbor: args.cbor })) as { value?: unknown };
      return { plutusData: typeof out?.value === 'string' ? JSON.parse(out.value) : out?.value };
    }, { keepRows: true }),
  );

  // ── Address, UTxO & assets ─────────────────────────────────────────

  server.registerTool(
    'get_address',
    {
      description:
        'Address summary: lovelace balance, native-asset balances, stake address, tx count. ' +
        'Returns found:false when the address has never appeared on-chain.',
      inputSchema: {
        address: bech32Address.describe('Bech32 payment address (addr… / addr_test…)'),
      },
    },
    run(async (args) => client.callAction('odata', 'GetAddressByBech32', { address: args.address }), {
      notFoundAs: (args) => ({ address: args.address }),
    }),
  );

  server.registerTool(
    'get_utxos',
    {
      description:
        'Unspent outputs. Pass EITHER address (bech32) OR credential (28-byte payment credential hash, 56 hex) - ' +
        'the credential form covers every bech32 address sharing that payment key/script hash and is always ' +
        'fresh: read from the UTxO set the host crawled, else from Koios. Each UTxO: txHash, outputIndex, ' +
        'lovelace, assets, inline datum / datum hash, reference script.' + PAGE_HINT,
      inputSchema: {
        address: bech32Address.optional().describe('Bech32 payment address'),
        credential: hex56('credential').optional().describe('Payment credential hash (56 hex)'),
        ...paging,
      },
    },
    run(async (args) => {
      if (!!args.address === !!args.credential) {
        throw new Error('pass exactly one of address / credential');
      }
      const page = { limit: args.limit, skip: args.skip };
      return args.address
        ? client.callAction('odata', 'GetUTxOsByAddress', { address: args.address, ...page })
        : client.callAction('odata', 'GetUTxOsByCredential', { credential: args.credential, ...page });
    }, { notFoundAs: (args) => ({ address: args.address, credential: args.credential }) }),
  );

  server.registerTool(
    'get_address_assets',
    {
      description:
        'Native assets held by an address: unit (policyId+assetNameHex), quantity, decoded asset name.' + PAGE_HINT,
      inputSchema: {
        address: bech32Address.describe('Bech32 payment address'),
        ...paging,
      },
    },
    run(async (args) =>
      client.callAction('odata', 'GetAssetsByAddress', { address: args.address, limit: args.limit, skip: args.skip }),
    { notFoundAs: (args) => ({ address: args.address }) }),
  );

  server.registerTool(
    'get_address_transactions',
    {
      description:
        'Most recent transactions touching an address (newest first): tx_hash, blockTime, netAmount, netAssets. ' +
        'limit plus skip reach at most the newest 100. To watch an address pass sinceTime: only transactions ' +
        'with a later block time come back. With waitMs the call waits for one, reading again every 5 seconds, ' +
        'and answers with an empty list when the time is up; pass the newest blockTime seen as the next sinceTime.',
      inputSchema: {
        address: bech32Address.describe('Bech32 payment address'),
        limit: clampedInt('limit', 1, 100, 20).describe('Max transactions (1-100, default 20)'),
        skip: z.number().int().min(0).max(99).optional().describe('Transactions to skip (0-99, default 0)'),
        sinceTime: amount('sinceTime').optional()
          .describe('Unix time in seconds; only transactions with a later block time'),
        waitMs: z.number().int().min(0).max(30000).optional()
          .describe('With sinceTime: wait up to this many milliseconds for a newer transaction (0-30000)'),
      },
    },
    run(async (args) => {
      if (args.waitMs && args.sinceTime === undefined) throw new Error('waitMs needs sinceTime');
      return client.callAction('odata', 'GetLatestTransactionsByAddress', {
        address: args.address, limit: args.limit, skip: args.skip, sinceTime: args.sinceTime, waitMs: args.waitMs,
      }, args.waitMs ? Math.max(config.timeoutMs, args.waitMs + 15000) : undefined);
    }, { notFoundAs: (args) => ({ address: args.address }) }),
  );

  server.registerTool(
    'get_asset_info',
    {
      description:
        'Native asset by unit (policyId + assetNameHex): total supply, mint/burn tx count, first mint, ' +
        'CIP-25 (on-chain, label 721) and CIP-26 (off-chain registry) metadata where available.',
      inputSchema: {
        unit: assetUnit.describe('policyId (56 hex) + assetNameHex (0-64 hex)'),
      },
    },
    run(async (args) => client.callAction('odata', 'GetAssetInfo', { unit: args.unit }), {
      notFoundAs: (args) => ({ unit: args.unit }),
    }),
  );

  server.registerTool(
    'get_asset_history',
    {
      description:
        'Mint / burn events of a native asset, most recent first: txHash, action, quantity, block time and ' +
        'height. limit plus skip reach at most the newest 100 events; older ones are in the AssetHistory ' +
        'entity set (query_entity with a filter on unit).',
      inputSchema: {
        unit: assetUnit.describe('policyId (56 hex) + assetNameHex (0-64 hex)'),
        limit: clampedInt('limit', 1, 100, 20).describe('Max events (1-100, default 20)'),
        skip: z.number().int().min(0).max(99).optional().describe('Events to skip (0-99, default 0)'),
      },
    },
    run(async (args) =>
      client.callAction('odata', 'GetAssetHistory', { unit: args.unit, limit: args.limit, skip: args.skip }),
    { notFoundAs: (args) => ({ unit: args.unit }) }),
  );

  // ── Staking & governance ───────────────────────────────────────────

  server.registerTool(
    'get_account',
    {
      description:
        'Stake account by stake address: controlled amount, rewards, withdrawals, delegated pool, DRep delegation.',
      inputSchema: {
        stakeAddress: stakeAddress.describe('Bech32 stake address (stake… / stake_test…)'),
      },
    },
    run(async (args) => client.callAction('odata', 'GetAccountByStakeAddress', { stakeAddress: args.stakeAddress }), {
      notFoundAs: (args) => ({ stakeAddress: args.stakeAddress }),
    }),
  );

  server.registerTool(
    'get_pool',
    {
      description: 'Stake pool by pool id: ticker, name, pledge, margin, fixed cost, live/active stake, saturation, delegators.',
      inputSchema: {
        poolId: poolId.describe('Bech32 pool id (pool1…)'),
      },
    },
    run(async (args) => client.callAction('odata', 'GetPoolById', { poolId: args.poolId }), {
      notFoundAs: (args) => ({ poolId: args.poolId }),
    }),
  );

  server.registerTool(
    'get_drep',
    {
      description: 'Governance DRep by id: voting power, active status, anchor URL/hash, delegator count.',
      inputSchema: {
        drepId: drepId.describe('Bech32 DRep id (drep1… / drep_script1…)'),
      },
    },
    run(async (args) => client.callAction('odata', 'GetDrepById', { drepId: args.drepId }), {
      notFoundAs: (args) => ({ drepId: args.drepId }),
    }),
  );

  // ── Crawled history ────────────────────────────────────────────────

  server.registerTool(
    'get_first_activity',
    {
      description:
        'First appearance on chain: for each address the first transaction with an output at it, for each ' +
        'policy the first transaction that minted a unit of it. Every item carries txHash, slot, blockHash, ' +
        'blockHeight and the slot and hash of the block before, a point to start a chain sync from; they are ' +
        'null when the crawled chain holds none. Reads the crawled chain only: complete is true when the crawl ' +
        'starts at Shelley or earlier and, with policies, covers the asset history; otherwise an earlier ' +
        'transaction may lie before crawlStartSlot. At most ' +
        '100 addresses and policies together; Byron addresses are refused.',
      inputSchema: {
        addresses: z.array(bech32Address).max(100).optional().describe('Bech32 payment addresses'),
        policies: z.array(hex56('policy')).max(100).optional().describe('Policy ids (56 hex each)'),
      },
    },
    run(async (args) => {
      const addresses = args.addresses ?? [];
      const policies = args.policies ?? [];
      const total = addresses.length + policies.length;
      if (total < 1 || total > 100) throw new Error('pass 1 to 100 addresses and policies together');
      return client.callAction('odata', 'GetFirstActivity', {
        addresses: addresses.length ? addresses : undefined,
        policies: policies.length ? policies : undefined,
      });
    }, { keepRows: true }),
  );

  server.registerTool(
    'get_epoch_data_gaps',
    {
      description:
        'Epochs of a range for which the host stores no protocol parameters (missingParameters, entity set ' +
        'EpochParameters) or no stake distribution (missingStake, EpochStakeDistributions). Check it before ' +
        'reading those sets over a range. toEpoch in the answer is the last epoch checked; a range is cut ' +
        'after 2000 epochs. Reads the database only.',
      inputSchema: {
        fromEpoch: z.number().int().nonnegative().describe('First epoch of the range'),
        toEpoch: z.number().int().nonnegative().optional().describe('Last epoch; default the newest stored epoch'),
      },
    },
    run(async (args) =>
      client.callAction('odata', 'GetEpochDataGaps', { fromEpoch: args.fromEpoch, toEpoch: args.toEpoch })),
  );
}
