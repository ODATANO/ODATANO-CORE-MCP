import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { makeRunner, type ToolContext } from './shared.js';

/** The key's own view: units of an API key, or the grant of a direct instance and its calls. */
export function registerUsageTools(server: McpServer, ctx: ToolContext): void {
  const { client, config } = ctx;
  const run = makeRunner(ctx);

  server.registerTool(
    'get_usage',
    {
      description:
        'What this key has left and what it spent. With an API key (oda_...): unitsLeft, validUntil, status, ' +
        'the products on the key, usage today and over 30 days by service and network, and the last calls ' +
        'with the units each one cost. Free. With an agent grant of a direct instance (odat_...): the grant ' +
        '(allowedActions, jobsUsedToday, maxJobsPerDay, validUntil) and its admitted calls by service and ' +
        'action between since and until. Read it before a burst, after a 402 (units exhausted) and after a 429.',
      inputSchema: {
        since: z.string().datetime().optional()
          .describe('Agent grants only: ISO timestamp in UTC, start of the window; default 30 days before until'),
        until: z.string().datetime().optional()
          .describe('Agent grants only: ISO timestamp in UTC, end of the window; default now'),
      },
    },
    run(async (args) => {
      if (config.token?.startsWith('oda_')) return client.gatewayMe();
      if (!config.token?.startsWith('odat_')) {
        throw new Error('get_usage needs ODATANO_ACCESS_KEY: an oda_... API key, or the odat_... agent grant of a direct instance');
      }
      const grant = (await client.callFunction('agent', 'GetGrantStatus')) as { grantId?: string };
      const usage = await client.callFunction('agent', 'GetGrantUsage', {
        grantId: grant.grantId, since: args.since ?? null, until: args.until ?? null,
      });
      return { grant, usage };
    }),
  );
}
