import { Address, Keypair, Networks, xdr } from '@stellar/stellar-sdk';
import { Buffer } from 'buffer';

import { extractDappAuthorizationSignature, wrapDappAuthorizationPreimage } from '../dappAuthorizationXdr';

// Public data from upstream spec/test-vectors/soroban-authorization-signing-v1.json.
const signer = 'GDLVVGABQKYQVN6VJP7NHSLEA45A5YLS6PNKMIZFV4BBU2HXA5IRVHUR';
const request =
  'AAAACs7gMC1ZhE0yvcqRXIID3USzP7t+3BkFHqN6vt8o7NRyAABwSIYPOjgAABCSAAAAAAAAAADXWpgBgrEKt9VL/tPJZAc6DuFy89qmIyWvAhpo9wdRGgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const unsigned =
  'AAAAAgAAAAAAAAAA11qYAYKxCrfVS/7TyWQHOg7hcvPapiMlrwIaaPcHURoAAHBIhg86OAAAEJIAAAAQAAAAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==';
const signed =
  'AAAAAgAAAAAAAAAA11qYAYKxCrfVS/7TyWQHOg7hcvPapiMlrwIaaPcHURoAAHBIhg86OAAAEJIAAAAQAAAAAQAAAAEAAAARAAAAAQAAAAIAAAAPAAAACnB1YmxpY19rZXkAAAAAAA0AAAAg11qYAYKxCrfVS/7TyWQHOg7hcvPapiMlrwIaaPcHURoAAAAPAAAACXNpZ25hdHVyZQAAAAAAAA0AAABAevG1Xj3vNsMgYgZVGRJgU2bGwj0yTkLz8Ld0tQ9qh2d6VnyDx8d6P74oviKmO3daUoy51UMH0N8rNyHH00gcDwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const expectedSignature =
  '7af1b55e3def36c3206206551912605366c6c23d324e42f3f0b774b50f6a87677a567c83c7c77a3fbe28be22a63b775a528cb9d54307d0df2b3721c7d3481c0f';
const currentLedger = 4241;

describe('reuse of protected Soroban authorization signer', () => {
  it('wraps the published AddressV2 example without changing a byte of signing input', () => {
    expect(wrapDappAuthorizationPreimage(request, signer, Networks.TESTNET, currentLedger)).toBe(unsigned);
    expect(extractDappAuthorizationSignature(request, signed, signer, Networks.TESTNET, currentLedger)).toBe(
      Buffer.from(expectedSignature, 'hex').toString('base64'),
    );
  });

  it('also wraps legacy preimages while selecting the reviewed wallet address', () => {
    const source = xdr.HashIdPreimage.fromXDR(request, 'base64').toXdrObject();
    if (source.type !== 10) throw new Error('fixture');
    const { networkId, nonce, signatureExpirationLedger, invocation } = source.sorobanAuthorizationWithAddress;
    const original = xdr.HashIdPreimage.fromXdrObject({
      type: 9,
      sorobanAuthorization: { networkId, nonce, signatureExpirationLedger, invocation },
    }).toXDR('base64');
    const legacy = xdr.SorobanAuthorizationEntry.fromXDR(
      wrapDappAuthorizationPreimage(original, signer, Networks.TESTNET, currentLedger),
      'base64',
    ).toXdrObject();
    expect(legacy.credentials).toMatchObject({
      type: 1,
      address: { address: Address.fromString(signer).toScAddress().toXdrObject() },
    });
  });

  it('rejects wrong network, wrong signer, expired payload, and mismatched native result', () => {
    expect(() => wrapDappAuthorizationPreimage(request, signer, Networks.PUBLIC, currentLedger)).toThrow();
    expect(() =>
      wrapDappAuthorizationPreimage(request, Keypair.random().publicKey(), Networks.TESTNET, currentLedger),
    ).toThrow();
    expect(() => wrapDappAuthorizationPreimage(request, signer, Networks.TESTNET, currentLedger + 1)).toThrow();
    const entry = xdr.SorobanAuthorizationEntry.fromXDR(signed, 'base64').toXdrObject();
    if (entry.credentials.type !== 2) throw new Error('fixture');
    entry.credentials.addressV2.nonce++;
    const changed = xdr.SorobanAuthorizationEntry.fromXdrObject(entry).toXDR('base64');
    expect(() =>
      extractDappAuthorizationSignature(request, changed, signer, Networks.TESTNET, currentLedger),
    ).toThrow();
    expect(() =>
      extractDappAuthorizationSignature(request, unsigned, signer, Networks.TESTNET, currentLedger),
    ).toThrow();
  });
});
