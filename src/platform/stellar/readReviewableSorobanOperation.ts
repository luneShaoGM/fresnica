import { Address, Asset, Networks, StrKey, xdr } from '@stellar/stellar-sdk';

import type { DappBlendIntent, DappSorobanIntent } from '../../capabilities/dapp-interaction/dappTransactionIntent';

const BLEND_V21_POOL_BY_NETWORK = new Map<string, string>([
  [Networks.TESTNET, 'CB3447A446DY3USGWPIDXTNQHF5EX24XDQA2EN6TAZP62JTPBTNOA52Q'],
  [Networks.PUBLIC, 'CBAKAZUEJBAFA2DCGBRS2WKJT3FNIMJBHTFL76AY7XMAVEINQNNIQWAO'],
]);

function address(value: xdr.ScVal | undefined): string | undefined {
  return value?.type === 'scvAddress' ? Address.fromScAddress(value.address).toString() : undefined;
}

function amount(value: xdr.ScVal | undefined): bigint | undefined {
  if (value?.type !== 'scvI128' || value.i128.hi < 0n) return undefined;
  const units = (value.i128.hi << 64n) | value.i128.lo;
  return units > 0n && units <= 0x7fff_ffff_ffff_ffffn ? units : undefined;
}

function formatAmount(units: bigint): string {
  const digits = units.toString().padStart(8, '0');
  return digits.slice(0, -7) + '.' + digits.slice(-7);
}

function transfer(
  call: xdr.InvokeContractArgs,
  source: string,
): Readonly<{ destination: string; units: bigint }> | undefined {
  if (call.functionName.toString() !== 'transfer' || call.args.length !== 3 || address(call.args[0]) !== source) {
    return undefined;
  }
  const destination = address(call.args[1]);
  const units = amount(call.args[2]);
  if (!destination || destination === source || units === undefined) return undefined;
  return { destination, units };
}

function readAsset(
  contract: string,
  networkPassphrase: string,
  writeKeys: readonly xdr.LedgerKey[],
  source: string,
  destination: string,
): Pick<DappSorobanIntent, 'assetCode' | 'assetIssuer'> | undefined {
  if (contract === Asset.native().contractId(networkPassphrase)) return { assetCode: 'XLM' };

  // Footprint entries are hints. Only the canonical network-specific contract ID establishes identity.
  for (const key of writeKeys) {
    if (key.type !== 'trustline') continue;
    const { accountId, asset: trustlineAsset } = key.trustLine;
    const holder = StrKey.encodeEd25519PublicKey(accountId.ed25519.value);
    if (holder !== source && holder !== destination) continue;
    if (trustlineAsset.type !== 'assetTypeCreditAlphanum4' && trustlineAsset.type !== 'assetTypeCreditAlphanum12') {
      continue;
    }
    const asset = Asset.fromOperation(trustlineAsset);
    if (
      asset.toTrustLineXdrObject().toXdr('base64') === trustlineAsset.toXdr('base64') &&
      asset.contractId(networkPassphrase) === contract
    ) {
      return { assetCode: asset.getCode(), assetIssuer: asset.getIssuer() };
    }
  }
  return undefined;
}

export function readReviewableSorobanOperation(
  operation: xdr.Operation,
  source: string,
  networkPassphrase: string,
  writeKeys: readonly xdr.LedgerKey[],
): DappSorobanIntent | undefined {
  if (operation.body.type !== 'invokeHostFunction') return undefined;
  const { hostFunction, auth } = operation.body.invokeHostFunctionOp;
  if (hostFunction.type !== 'hostFunctionTypeInvokeContract' || auth.length !== 1) return undefined;
  const entry = auth[0];
  if (entry.credentials.type !== 'sorobanCredentialsSourceAccount') return undefined;

  const call = hostFunction.invokeContract;
  const root = entry.rootInvocation;
  if (
    root.function.type !== 'sorobanAuthorizedFunctionTypeContractFn' ||
    root.function.contractFn.toXdr('base64') !== call.toXdr('base64')
  ) {
    return undefined;
  }

  const contract = Address.fromScAddress(call.contractAddress).toString();
  const method = call.functionName.toString();
  if (method === 'transfer' && root.subInvocations.length === 0) {
    const movement = transfer(call, source);
    if (!movement) return undefined;
    const asset = readAsset(contract, networkPassphrase, writeKeys, source, movement.destination);
    if (!asset) return undefined;
    return Object.freeze({
      type: 'soroban-transfer',
      contract,
      destination: movement.destination,
      amount: formatAmount(movement.units),
      ...asset,
    });
  }

  return readReviewableBlendInvocation(root, source, networkPassphrase);
}

// Reuse only the typed invocation projection. Envelope and AddressV2 checks
// (including their distinct preimages, credentials and signers) stay separate.
export function readReviewableBlendInvocation(
  root: xdr.SorobanAuthorizedInvocation,
  source: string,
  networkPassphrase: string,
): DappBlendIntent | undefined {
  if (root.function.type !== 'sorobanAuthorizedFunctionTypeContractFn') return undefined;
  const call = root.function.contractFn;
  const contract = Address.fromScAddress(call.contractAddress).toString();
  if (contract !== BLEND_V21_POOL_BY_NETWORK.get(networkPassphrase) || call.functionName.toString() !== 'submit')
    return undefined;
  const [from, spender, to, requests] = call.args;
  if (
    call.args.length !== 4 ||
    [from, spender, to].some(arg => address(arg) !== source) ||
    requests?.type !== 'scvVec' ||
    requests.vec?.length !== 1
  ) {
    return undefined;
  }
  const nativeToken = Asset.native().contractId(networkPassphrase);
  const request = requests.vec[0];
  if (request.type !== 'scvMap' || request.map?.length !== 3) return undefined;
  const [requestedAddress, requestedAmount, requestedType] = request.map;
  if (
    requestedAddress.key.type !== 'scvSymbol' ||
    requestedAddress.key.sym.toString() !== 'address' ||
    address(requestedAddress.val) !== nativeToken ||
    requestedAmount.key.type !== 'scvSymbol' ||
    requestedAmount.key.sym.toString() !== 'amount' ||
    requestedType.key.type !== 'scvSymbol' ||
    requestedType.key.sym.toString() !== 'request_type' ||
    requestedType.val.type !== 'scvU32'
  ) {
    return undefined;
  }
  const requestTypes = [
    'soroban-supply',
    'soroban-withdraw',
    'soroban-supply-collateral',
    'soroban-withdraw-collateral',
    'soroban-borrow',
    'soroban-repay',
  ] as const;
  const type = requestTypes[requestedType.val.u32];
  const requestedUnits = amount(requestedAmount.val);
  if (!type || requestedUnits === undefined) return undefined;
  const intoPool = type === 'soroban-supply' || type === 'soroban-supply-collateral' || type === 'soroban-repay';
  if (root.subInvocations.length !== (intoPool ? 1 : 0)) return undefined;
  if (intoPool) {
    // Only transfers authorized by the user appear under their auth root.
    // The pool authorizes its own outbound transfers; they are not user subcalls.
    const nested = root.subInvocations[0];
    if (
      nested.function.type !== 'sorobanAuthorizedFunctionTypeContractFn' ||
      nested.subInvocations.length !== 0 ||
      Address.fromScAddress(nested.function.contractFn.contractAddress).toString() !== nativeToken
    )
      return undefined;
    const movement = transfer(nested.function.contractFn, source);
    if (!movement || movement.destination !== contract || movement.units !== requestedUnits) return undefined;
  }
  return Object.freeze({
    type,
    contract,
    destination: intoPool ? contract : source,
    // For withdrawals the requested amount is a cap, not a quote.
    amount: formatAmount(requestedUnits),
    assetCode: 'XLM',
    blendAuthorization: Object.freeze({
      account: source,
      assetContract: nativeToken,
      requestType: requestedType.val.u32,
      transfersXlmToPool: intoPool,
    }),
  });
}
