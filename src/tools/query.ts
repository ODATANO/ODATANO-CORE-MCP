import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { makeRunner, type ToolContext } from './shared.js';

/** Entity sets of the read service: what the Get* reads stored and what the host crawled. */
export const QUERY_ENTITIES = [
  'NetworkInformation',
  'Blocks',
  'Epochs',
  'Pools',
  'Dreps',
  'PoolEpochSnapshots',
  'DrepEpochSnapshots',
  'EpochLedgerSnapshots',
  'EpochParameters',
  'EpochStakeDistributions',
  'EpochPoolStakes',
  'AccountEpochSnapshots',
  'Assets',
  'AssetHistory',
  'Transactions',
  'TransactionMetadata',
  'TransactionInputs',
  'TransactionOutputs',
  'TransactionInputAssets',
  'TransactionOutputAssets',
  'TransactionCertificates',
  'TransactionWithdrawals',
  'TransactionDatums',
  'TransactionRedeemers',
  'Accounts',
  'Addresses',
  'AddressAssets',
  'AddressUTxOs',
  'AddressTransactions',
  'UTxOAssets',
  'LedgerUTxOs',
  'LedgerUTxOAssets',
  'LedgerAddresses',
  'LedgerAddressAssets',
  'LedgerAccounts',
  'LedgerProtocolParameters',
] as const;

export function registerQueryTools(server: McpServer, ctx: ToolContext): void {
  const { client, config } = ctx;
  const run = makeRunner(ctx);

  server.registerTool(
    'query_entity',
    {
      description:
        'Generic OData V4 query over the chain entity sets of the ODATANO index: what the get_* tools stored, ' +
        'plus the blocks, transactions, ledger state (Ledger*) and epoch snapshots the host crawled. Options: ' +
        '$filter, $select, $expand (e.g. "inputs,outputs" on Transactions), $orderby, $top/$skip, $count. ' +
        'NetworkInformation, Pools, Dreps, Assets, Addresses, AddressAssets, AddressUTxOs, UTxOAssets and ' +
        'Accounts hold what a get_* read stored and show a row only for the cache time of the host after ' +
        'that read; they do not list the chain. Assets needs an eq filter on unit and returns a row only ' +
        'after a read stored it; get_asset_info fetches one. TransactionInputAssets needs an eq filter on ' +
        'input_txSeq. ' +
        'The sets that grow with the chain (Blocks, Transactions and their parts, Assets, AssetHistory, the ' +
        'Ledger* sets, the snapshots per epoch) answer only a read an index serves; any other is refused with ' +
        '400 ODATANO_QUERY_NOT_INDEXED, and the message names the fields a filter can start with. On those ' +
        'sets: filter on an indexed field ("blockHeight ge 5000000" on Transactions, "epochNumber eq 300" on ' +
        'Blocks, "id eq \'674\'" for a label on TransactionMetadata); order by an index ("height desc" on ' +
        'Blocks, "blockHeight desc" on Transactions) or after an eq filter; count only with an eq filter on an indexed field (Blocks also counts ' +
        'a range); no functions such as contains and no $search. A read that runs longer than the read ' +
        'timeout of the host (15 s by default) is cancelled with 503 ODATANO_QUERY_TIMEOUT: narrow the filter. Int64 and ' +
        'Decimal fields are returned as strings. Read-only; write verbs are rejected upstream with 405. ' +
        `Results are capped at ${config.maxRows} rows unless top is set lower; skip pages them. ` +
        'A deep skip runs into the read timeout: page a large set by a range on an indexed field ' +
        '("txSeq ge … and txSeq lt …" on Transactions). ' +
        `Entities: ${QUERY_ENTITIES.join(', ')}. Accounts rows carry no addresses; get_account lists them.`,
      inputSchema: {
        entity: z.enum(QUERY_ENTITIES).describe('Entity set name'),
        filter: z.string().max(4000).optional().describe('OData $filter expression'),
        select: z.string().max(1000).optional().describe('Comma-separated $select list'),
        expand: z.string().max(500).optional().describe('Comma-separated $expand list (compositions/associations)'),
        orderby: z.string().max(500).optional().describe('$orderby, e.g. "height desc" on Blocks'),
        top: z.number().int().min(1).max(config.maxRows).optional()
          .describe(`Max rows (1-${config.maxRows}, default ${config.maxRows})`),
        skip: z.number().int().nonnegative().optional().describe('Rows to skip (paging)'),
        count: z.boolean().optional().describe('Include the total match count as `count`'),
      },
    },
    run(async (args) => {
      const payload = (await client.queryEntity('odata', args.entity, {
        filter: args.filter,
        select: args.select,
        expand: args.expand,
        orderby: args.orderby,
        top: args.top ?? config.maxRows,
        skip: args.skip,
        count: args.count,
      })) as Record<string, unknown>;
      // Collection responses are { value: [...] } (+ count when requested).
      const rows = Array.isArray(payload?.value) ? (payload.value as unknown[]) : [];
      return {
        entity: args.entity,
        returned: rows.length,
        ...(payload?.count !== undefined ? { count: payload.count } : {}),
        rows,
      };
    }),
  );
}
