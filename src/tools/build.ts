import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  amount, bech32Address, hex64, hexString, jsonValue, mintActions, network, posixMs, uuid,
} from '../schemas.js';
import { JSON_HINT, makeRunner, UNSIGNED_HINT, type ToolContext } from './shared.js';

/*
 * Build tools over CardanoTransactionService. Every Build* action returns a
 * TransactionBuilds row: { id (buildId), unsignedTxCbor, fee, ttl, status,
 * scriptAddress?, scriptHash?, ... }. Nothing is signed here - the host never
 * holds the sender's key in this flow - so exposing the full parameter set is
 * safe: the worst outcome of a bad build is an unsigned CBOR nobody signs.
 */

const VALIDITY_END =
  'Optional validity-interval end, Posix milliseconds. Defaults to now + 3 600 000 ms, or to validityStartMs + ' +
  '3 600 000 ms when that start lies in the future. At most 24 hours ahead, else 400.';

const transferValidity = {
  validityStartMs: posixMs('validityStartMs').optional()
    .describe('Optional validity-interval start, Posix milliseconds. No start is set when omitted.'),
  validityEndMs: posixMs('validityEndMs').optional().describe(VALIDITY_END),
};

const scriptValidity = {
  validityStartMs: posixMs('validityStartMs').optional()
    .describe('Optional validity-interval start, Posix milliseconds. Defaults to now - 120 000 ms.'),
  validityEndMs: posixMs('validityEndMs').optional().describe(VALIDITY_END),
};

const scriptParams = {
  scriptParamsJson: jsonValue('scriptParamsJson', 'array').optional()
    .describe('Optional JSON array of PlutusData parameters applied to the script before hashing/building ' +
      '(parameterized validators). Typed entries {"uplc":"data"|"bytes"|"int"|"bool"|"unit","value":…} are ' +
      'applied as native UPLC constants; bare PlutusData entries mean "data".'),
};

const forceInputs = {
  forceInputsJson: jsonValue('forceInputsJson', 'array').optional()
    .describe('Optional JSON array of {txHash, outputIndex} UTxOs that MUST be consumed (one-shot mint seeds, ' +
      'token-carrying UTxOs, deterministic input control)'),
};

const protectInputs = {
  protectInputsJson: jsonValue('protectInputsJson', 'array').optional()
    .describe('Optional JSON array of {txHash, outputIndex} UTxOs of the sender that must never be spent: left ' +
      'out of coin selection and collateral'),
};

const outputDatumCbor = {
  outputDatumCbor: hexString('outputDatumCbor').optional()
    .describe('Optional inline datum for the recipient output as PlutusData CBOR hex, written byte for byte. ' +
      'Use it instead of outputDatumJson when the datum bytes must match exactly.'),
};

const ensureMinAda = {
  ensureMinAda: z.boolean().optional()
    .describe('When true, a lovelaceAmount below the min-ADA of the recipient output is raised to it; ' +
      'otherwise such a request is refused with the required amount'),
};

const referenceInputs = {
  referenceInputsJson: jsonValue('referenceInputsJson', 'array').optional()
    .describe('Optional JSON array of {txHash, outputIndex} CIP-31 reference inputs (read-only, not consumed): ' +
      'oracle feeds, shared config UTxOs, reference-script UTxOs'),
};

const referenceScript = {
  referenceScriptHex: hexString('referenceScriptHex').optional()
    .describe('Optional Plutus V3 validator CBOR hex attached as CIP-33 reference script on the primary output. ' +
      'Inflates the output min-ADA significantly - lovelaceAmount must cover it.'),
};

const requiredSigners = {
  requiredSignersJson: jsonValue('requiredSignersJson', 'array').optional()
    .describe('Optional JSON array of 28-byte Ed25519 key hashes (56 hex each) that must sign; needed by validators ' +
      'checking extra_signatories. Get a hash via extract_payment_key_hash.'),
};

export function registerBuildTools(server: McpServer, ctx: ToolContext): void {
  const { client } = ctx;
  const run = makeRunner(ctx);

  server.registerTool(
    'build_ada_transfer',
    {
      description:
        'Build a simple ADA transfer (optionally carrying native assets, an inline datum, or locking at a ' +
        'Plutus script address). Coin selection, fee and change are computed by the host (Buildooor).' +
        UNSIGNED_HINT + JSON_HINT,
      inputSchema: {
        senderAddress: bech32Address.describe('Sender / fee payer (bech32)'),
        recipientAddress: bech32Address.describe('Recipient (bech32); ignored when lockOnScript is true'),
        lovelaceAmount: amount('lovelaceAmount').describe('Amount in lovelace (1 ADA = 1000000)'),
        changeAddress: bech32Address.optional().describe('Change address; defaults to senderAddress'),
        outputDatumJson: jsonValue('outputDatumJson').optional()
          .describe('Optional inline datum for the recipient output (PlutusData JSON, DetailedSchema). Required when sending to a script address.'),
        ...outputDatumCbor,
        ...ensureMinAda,
        assetsJson: jsonValue('assetsJson', 'array').optional()
          .describe('Optional native assets for the output: [{"unit":"policyId+assetNameHex","quantity":"amount"}]'),
        ...forceInputs,
        ...protectInputs,
        validatorScript: hexString('validatorScript').optional()
          .describe('Optional Plutus validator CBOR hex; required when lockOnScript is true (used only to derive the target script address)'),
        ...scriptParams,
        lockOnScript: z.boolean().optional()
          .describe('When true, route the output to the enterprise script address derived from validatorScript (+ scriptParamsJson) instead of recipientAddress'),
        ...referenceScript,
        ...transferValidity,
      },
    },
    run(async (args) => client.callAction('transaction', 'BuildSimpleAdaTransaction', args), { keepCbor: true }),
  );

  server.registerTool(
    'build_metadata_transaction',
    {
      description:
        'Build an ADA transfer that carries transaction metadata (CIP-20 message, label-1447 financial anchor, ' +
        'any label -> JSON). Use lovelaceAmount = min-ADA and recipient = sender for a pure anchoring tx. ' +
        'The transaction expires one hour after the build.' +
        UNSIGNED_HINT + JSON_HINT,
      inputSchema: {
        senderAddress: bech32Address.describe('Sender / fee payer (bech32)'),
        recipientAddress: bech32Address.describe('Recipient (bech32); may equal senderAddress'),
        lovelaceAmount: amount('lovelaceAmount').describe('Amount in lovelace'),
        changeAddress: bech32Address.optional().describe('Change address; defaults to senderAddress'),
        metadataJson: jsonValue('metadataJson', 'object')
          .describe('Metadata as JSON object keyed by numeric label string, e.g. {"674":{"msg":["hello"]}}'),
      },
    },
    run(async (args) => client.callAction('transaction', 'BuildTransactionWithMetadata', args), { keepCbor: true }),
  );

  server.registerTool(
    'build_multi_asset_transfer',
    {
      description:
        'Build a transfer of native assets (tokens / NFTs) together with ADA to one recipient.' +
        UNSIGNED_HINT + JSON_HINT,
      inputSchema: {
        senderAddress: bech32Address.describe('Sender / fee payer (bech32)'),
        recipientAddress: bech32Address.describe('Recipient (bech32)'),
        lovelaceAmount: amount('lovelaceAmount').describe('Lovelace to send along (must cover min-ADA of the token output)'),
        assetsJson: jsonValue('assetsJson', 'array')
          .describe('Assets to send: [{"unit":"policyId+assetNameHex","quantity":"amount"}]'),
        changeAddress: bech32Address.optional().describe('Change address; defaults to senderAddress'),
        outputDatumJson: jsonValue('outputDatumJson').optional()
          .describe('Optional inline datum for the recipient output (PlutusData JSON). Required for script addresses.'),
        ...outputDatumCbor,
        ...ensureMinAda,
        ...referenceScript,
        ...transferValidity,
      },
    },
    run(async (args) => client.callAction('transaction', 'BuildMultiAssetTransaction', args), { keepCbor: true }),
  );

  server.registerTool(
    'build_mint_transaction',
    {
      description:
        'Build a mint or burn of native assets under a Plutus (V3) minting policy. Supports parameterized policies, ' +
        'required signers, inline datum on the recipient output, extra outputs that carry the minted assets, ' +
        'several policies in one mint, CIP-31 reference inputs, CIP-33 reference-script deploy, metadata ' +
        '(CIP-25 label 721 goes in metadataJson) and forced inputs for one-shot policies. ' +
        'Redeemer/datum JSON may contain __INPUT_IDX:<txHash>#<outputIndex>__ placeholders that resolve to the ' +
        'input index after coin selection.' + UNSIGNED_HINT + JSON_HINT,
      inputSchema: {
        senderAddress: bech32Address.describe('Sender / fee payer (bech32)'),
        recipientAddress: bech32Address.describe('Receiver of the minted assets (bech32)'),
        lovelaceAmount: amount('lovelaceAmount').describe('Lovelace sent with the minted assets (must cover min-ADA)'),
        mintActionsJson: mintActions('mintActionsJson')
          .describe('Mint/burn actions: [{"assetUnit":"policyId+assetNameHex","quantity":"amount"}] (negative quantity = burn, 0 is refused). ' +
            'For several policies an action may carry its own "mintingPolicyScript" (CBOR hex, parameters already applied) and ' +
            '"redeemerJson" (PlutusData JSON as a string); actions of one policy must agree on the redeemer.'),
        mintingPolicyScript: hexString('mintingPolicyScript')
          .describe('Minting policy script CBOR hex (as emitted by Aiken/Plutus; do NOT unwrap). Actions without their own script mint under it.'),
        changeAddress: bech32Address.optional().describe('Change address; defaults to senderAddress'),
        ...requiredSigners,
        ...scriptParams,
        inlineDatumJson: jsonValue('inlineDatumJson').optional()
          .describe('Optional PlutusData JSON inline datum on the recipient output (tokens carrying state)'),
        mintRedeemerJson: jsonValue('mintRedeemerJson').optional()
          .describe('Optional PlutusData JSON redeemer for the policy; defaults to integer 0'),
        lockOnScript: z.boolean().optional()
          .describe('When true (with scriptParamsJson), route the output to the applied script\'s enterprise address instead of recipientAddress'),
        ...forceInputs,
        ...protectInputs,
        ...referenceInputs,
        extraOutputsJson: jsonValue('extraOutputsJson', 'array').optional()
          .describe('Optional additional outputs after the primary one: [{address, lovelaceAmount, assets?:[{unit,quantity}], inlineDatumJson?, referenceScriptHex?}]. ' +
            'When present they carry the minted assets (declare each minted unit in an entry\'s assets) and the primary output stays ADA-only: ' +
            'each token on its own output with its own inline datum.'),
        metadataJson: jsonValue('metadataJson', 'object').optional()
          .describe('Optional metadata object keyed by numeric label string (CIP-25: {"721":{...}})'),
        ...referenceScript,
        ...scriptValidity,
      },
    },
    run(async (args) => client.callAction('transaction', 'BuildMintTransaction', args), { keepCbor: true }),
  );

  server.registerTool(
    'build_plutus_spend',
    {
      description:
        'Build a transaction spending a UTxO locked at a Plutus (V3) script address: validator + redeemer + the ' +
        'script UTxO (txHash#index), optional datum (hash-based), continuing-output inline datum, extra outputs, ' +
        'combined mint, CIP-31 reference inputs, CIP-33 reference script, required signers. The host evaluates ' +
        'the script locally for the ExUnits budget; on-chain validation at submit stays authoritative.' +
        UNSIGNED_HINT + JSON_HINT,
      inputSchema: {
        senderAddress: bech32Address.describe('Fee payer / collateral provider (bech32)'),
        recipientAddress: bech32Address.describe('Receiver of the unlocked funds (bech32)'),
        lovelaceAmount: amount('lovelaceAmount').describe('Lovelace to send to recipientAddress'),
        validatorScript: hexString('validatorScript').describe('Plutus validator CBOR hex (as emitted by the compiler; do NOT unwrap)'),
        scriptTxHash: hex64('scriptTxHash').describe('Tx hash of the UTxO locked at the script address'),
        scriptOutputIndex: z.number().int().nonnegative().describe('Output index of the locked UTxO'),
        redeemerJson: jsonValue('redeemerJson').describe('Redeemer as PlutusData JSON (constructor/fields, int, bytes, list, map)'),
        datumJson: jsonValue('datumJson').optional().describe('Optional datum PlutusData JSON (only for hash-based datums; inline datums are read from the UTxO)'),
        changeAddress: bech32Address.optional().describe('Change address; defaults to senderAddress'),
        ...requiredSigners,
        ...scriptParams,
        inlineDatumJson: jsonValue('inlineDatumJson').optional()
          .describe('Optional PlutusData JSON inline datum for the recipient output (state-machine continuing output)'),
        lockOnScript: z.boolean().optional()
          .describe('When true (with scriptParamsJson), route the output back to the applied script\'s enterprise address'),
        ...forceInputs,
        ...protectInputs,
        extraOutputsJson: jsonValue('extraOutputsJson', 'array').optional()
          .describe('Optional additional outputs after the primary one: [{address, lovelaceAmount, assets?:[{unit,quantity}], inlineDatumJson?, referenceScriptHex?}]'),
        mintActionsJson: mintActions('mintActionsJson').optional()
          .describe('Optional mint/burn actions for a combined spend+mint: [{"assetUnit","quantity"}] (0 is refused); requires mintingPolicyScript'),
        mintingPolicyScript: hexString('mintingPolicyScript').optional()
          .describe('Optional minting policy CBOR hex (required with mintActionsJson; if byte-equal to validatorScript, scriptParamsJson applies to it too)'),
        mintRedeemerJson: jsonValue('mintRedeemerJson').optional()
          .describe('Optional PlutusData JSON redeemer for the policy; defaults to integer 0; supports __INPUT_IDX__ placeholders'),
        ...referenceInputs,
        ...referenceScript,
        ...scriptValidity,
      },
    },
    run(async (args) => client.callAction('transaction', 'BuildPlutusSpendTransaction', args), { keepCbor: true }),
  );

  server.registerTool(
    'build_plutus_transaction',
    {
      description:
        'Build one transaction from parts: spend several script UTxOs, each with its own redeemer and its ' +
        'validator inline or as a reference-script UTxO, mint under several policies, withdraw and register ' +
        'or deregister stake credentials. Script inputs are optional, so a mint or a withdraw-zero alone ' +
        'works. The outputs are built exactly in the given order, change comes after them; collateral is ' +
        'added only when a script runs. The execution units of every redeemer come back under redeemers. In ' +
        'redeemer and datum JSON, __INPUT_IDX:<txHash>#<n>__ resolves to the index in the sorted inputs, ' +
        '__REF_IDX:<txHash>#<n>__ to the index in the sorted reference inputs and ' +
        '__WDRL_IDX:<credential hash>__ to the index in the withdrawals.' + UNSIGNED_HINT + JSON_HINT,
      inputSchema: {
        senderAddress: bech32Address.describe('Pays the fee, funds the rest and provides the ADA-only collateral (bech32)'),
        changeAddress: bech32Address.optional().describe('Change address; defaults to senderAddress'),
        scriptInputsJson: jsonValue('scriptInputsJson', 'array').optional()
          .describe('Optional script UTxOs to spend, at most 16: [{txHash, outputIndex, validatorScript (CBOR hex) | ' +
            'referenceScript: {txHash, outputIndex}, scriptParamsJson?, redeemerJson | redeemerCbor, datumJson | datumCbor ' +
            '(hash datums only)}]. The Cbor forms take PlutusData CBOR hex byte for byte.'),
        outputsJson: jsonValue('outputsJson', 'array')
          .describe('Outputs in this order: [{address, lovelaceAmount, assets?: [{unit, quantity}], inlineDatumJson? | ' +
            'inlineDatumCbor? | datumHash?, referenceScriptHex?}]. Each is min-ADA checked; change is appended after them ' +
            'and never merged into one.'),
        referenceInputsJson: jsonValue('referenceInputsJson', 'array').optional()
          .describe('Optional JSON array of {txHash, outputIndex} read-only reference inputs; the reference-script UTxOs of ' +
            'scriptInputsJson are added automatically'),
        forceInputsJson: jsonValue('forceInputsJson', 'array').optional()
          .describe('Optional JSON array of {txHash, outputIndex} UTxOs that must be consumed. A UTxO of another key address ' +
            'needs the payment key hash of that address in requiredSignersJson, and outputsJson must spend every unit it ' +
            'brings; it is never collateral.'),
        ...protectInputs,
        withdrawalsJson: jsonValue('withdrawalsJson', 'array').optional()
          .describe('Optional withdrawals, at most 16: [{rewardAddress, lovelace (0 allowed), stakingScript (CBOR hex) | ' +
            'referenceScript: {txHash, outputIndex}, scriptParamsJson?, redeemerJson | redeemerCbor}]. With a script the ' +
            'withdrawal runs it (withdraw-zero pattern), without one the stake key signs. The reward account must be ' +
            'registered on chain.'),
        certificatesJson: jsonValue('certificatesJson', 'array').optional()
          .describe('Optional certificates, at most 16: [{type: "registerStake" | "deregisterStake", stakeAddress, deposit?, ' +
            'stakingScript (CBOR hex) | referenceScript: {txHash, outputIndex}, scriptParamsJson?, redeemerJson | ' +
            'redeemerCbor}]. A registration without a script needs no witness; a deregistration needs the script of a ' +
            'script credential or the witness of a key credential. The builder balances the deposit.'),
        ...requiredSigners,
        mintActionsJson: mintActions('mintActionsJson').optional()
          .describe('Optional mint/burn actions, each naming its own policy: [{assetUnit, quantity, mintingPolicyScript | ' +
            'referenceScript: {txHash, outputIndex}, redeemerJson?}] (0 is refused). With referenceScript the policy id in ' +
            'assetUnit must be the hash of that script. Minted assets go where outputsJson puts them.'),
        ...scriptValidity,
      },
    },
    run(async (args) => client.callAction('transaction', 'BuildPlutusTransaction', args), { keepCbor: true }),
  );

  server.registerTool(
    'set_collateral',
    {
      description:
        'Ensure a dedicated ADA-only collateral UTxO exists for Plutus transactions: checks the address for an ' +
        'ADA-only UTxO of >= 5 ADA without a reference script plus a second UTxO and, if missing, builds a ' +
        'self-send that creates a 5 ADA UTxO. Returns the ' +
        'build (to sign + submit) or a no-op result when collateral is already fine.' + UNSIGNED_HINT,
      inputSchema: {
        address: bech32Address.describe('Address to check / prepare (bech32)'),
      },
    },
    run(async (args) => client.callAction('transaction', 'SetCollateral', { address: args.address }), { keepCbor: true }),
  );

  server.registerTool(
    'get_build_details',
    {
      description:
        'Re-fetch a transaction build by buildId: unsigned CBOR, fee, ttl, status (built / signed / submitted), ' +
        'derived script address, inputs/outputs recorded at build time. Returns found:false for unknown ids.',
      inputSchema: {
        buildId: uuid('buildId').describe('Build id returned by a build_* tool'),
      },
    },
    run(async (args) => client.callAction('transaction', 'GetBuildDetails', { buildId: args.buildId }), {
      keepCbor: true,
      notFoundAs: (args) => ({ buildId: args.buildId }),
    }),
  );

  server.registerTool(
    'derive_script_address',
    {
      description:
        'Utility: apply optional PlutusData parameters to a validator script and return its enterprise script ' +
        'address (bech32) and 28-byte script hash. Pure derivation - no transaction, no chain call. Script hex ' +
        'from Aiken/Plutus compilers is CBOR-wrapped flat UPLC; pass it as-is (unwrapping changes the hash).' + JSON_HINT,
      inputSchema: {
        validatorScript: hexString('validatorScript').describe('Validator script CBOR hex'),
        ...scriptParams,
        network: network.optional().describe('Network override for the address prefix; defaults to the host network'),
      },
    },
    run(async (args) => client.callAction('transaction', 'DeriveScriptAddress', args)),
  );

  server.registerTool(
    'extract_payment_key_hash',
    {
      description:
        'Utility: decode a bech32 address and return its 28-byte payment key hash (56 hex). Pure decoding, no ' +
        'chain call. Use it for requiredSignersJson or credential-based UTxO queries. An address with a script ' +
        'payment credential is refused; derive_script_address returns a script hash.',
      inputSchema: {
        address: bech32Address.describe('Bech32 address (addr… / addr_test…)'),
      },
    },
    run(async (args) => client.callAction('transaction', 'ExtractPaymentKeyHash', { address: args.address })),
  );
}
