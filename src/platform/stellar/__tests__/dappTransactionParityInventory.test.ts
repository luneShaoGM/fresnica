import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { xdr } from '@stellar/stellar-sdk';

type Scope = readonly [status: 'bounded' | 'candidate' | 'blocked' | 'excluded', string, string, string];
const ledger = JSON.parse(
  readFileSync(join(__dirname, '../../../../docs/behavior-specs/dapp-transaction-parity.json'), 'utf8'),
) as Readonly<{ sdk: string; xdr: Record<string, Record<string, Scope>>; crossCutting: Record<string, Scope> }>;

const cases = {
  OperationType: xdr.OperationType,
  EnvelopeType: xdr.EnvelopeType,
  HostFunctionType: xdr.HostFunctionType,
  SorobanCredentialsType: xdr.SorobanCredentialsType,
  SorobanAuthorizedFunctionType: xdr.SorobanAuthorizedFunctionType,
  PreconditionType: xdr.PreconditionType,
  SignerKeyType: xdr.SignerKeyType,
  MemoType: xdr.MemoType,
  ClaimPredicateType: xdr.ClaimPredicateType,
  ScAddressType: xdr.ScAddressType,
  AssetType: xdr.AssetType,
  RevokeSponsorshipType: xdr.RevokeSponsorshipType,
  ContractIdPreimageType: xdr.ContractIdPreimageType,
  ContractExecutableType: xdr.ContractExecutableType,
};

it('inventories every actual Stellar SDK discriminant, with an explicit boundary and exit evidence for every row', () => {
  const packageJson = JSON.parse(readFileSync(join(__dirname, '../../../../package.json'), 'utf8')) as {
    dependencies: Record<string, string>;
  };
  expect(ledger.sdk).toBe(packageJson.dependencies['@stellar/stellar-sdk']);
  expect(Object.keys(ledger.xdr).sort()).toEqual(Object.keys(cases).sort());
  for (const [name, enumType] of Object.entries(cases)) {
    expect(Object.keys(ledger.xdr[name]).sort()).toEqual([...enumType.schema.nameByValue.values()].sort());
  }
  for (const row of [
    ...Object.values(ledger.xdr).flatMap(scope => Object.values(scope)),
    ...Object.values(ledger.crossCutting),
  ]) {
    expect(row).toHaveLength(4);
    expect(['bounded', 'candidate', 'blocked', 'excluded']).toContain(row[0]);
    expect(row.slice(1).every(value => typeof value === 'string' && value.trim().length > 15)).toBe(true);
  }
  expect(ledger.xdr.EnvelopeType.envelopeTypeTxFeeBump[0]).toBe('candidate');
});
