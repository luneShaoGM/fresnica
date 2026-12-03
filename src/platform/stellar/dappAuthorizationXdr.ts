import { Address, buildAuthorizationEntryPreimage, hash, Keypair, StrKey, xdr } from '@stellar/stellar-sdk';
import { Buffer } from 'buffer';

// Only used by the reviewed dApp authorization path, not a generic signing entry point.
const MAX_BASE64_LENGTH = 16_384;
const LEGACY_PREIMAGE = 9;
const ADDRESS_BOUND_PREIMAGE = 10;

export function wrapDappAuthorizationPreimage(
  original: string,
  publicKey: string,
  networkPassphrase: string,
  currentLedger: number,
): string {
  if (
    original.length > MAX_BASE64_LENGTH ||
    !StrKey.isValidEd25519PublicKey(publicKey) ||
    !Number.isInteger(currentLedger) ||
    currentLedger <= 0
  )
    throw new Error('invalid-authorization');
  const parsed = xdr.HashIdPreimage.fromXDR(original, 'base64');
  if (parsed.toXDR('base64') !== original) throw new Error('invalid-authorization');
  const preimage = parsed.toXdrObject();
  if (preimage.type !== LEGACY_PREIMAGE && preimage.type !== ADDRESS_BOUND_PREIMAGE)
    throw new Error('unsupported-authorization');

  const fields =
    preimage.type === LEGACY_PREIMAGE ? preimage.sorobanAuthorization : preimage.sorobanAuthorizationWithAddress;
  const selected = Address.fromString(publicKey).toScAddress();
  if (
    preimage.type === ADDRESS_BOUND_PREIMAGE &&
    xdr.ScAddress.fromXdrObject(preimage.sorobanAuthorizationWithAddress.address).toXDR('base64') !==
      selected.toXDR('base64')
  )
    throw new Error('wrong-account');
  if (fields.signatureExpirationLedger <= currentLedger) throw new Error('authorization-expired');
  const credentials = {
    address: selected.toXdrObject(),
    nonce: fields.nonce,
    signatureExpirationLedger: fields.signatureExpirationLedger,
    signature: xdr.ScVal.scvVec([]).toXdrObject(),
  };
  const entry = xdr.SorobanAuthorizationEntry.fromXdrObject({
    credentials:
      preimage.type === LEGACY_PREIMAGE ? { type: 1, address: credentials } : { type: 2, addressV2: credentials },
    rootInvocation: fields.invocation,
  });
  if (
    original !==
    buildAuthorizationEntryPreimage(entry, fields.signatureExpirationLedger, networkPassphrase).toXDR('base64')
  )
    throw new Error('authorization-preimage-mismatch');
  return entry.toXDR('base64');
}

// A compatibility hint is only returned for a canonical legacy request
// on the selected network. This never makes that request reviewable or signable.
export function isLegacyDappAuthorizationPreimage(
  preimage: string,
  publicKey: string,
  networkPassphrase: string,
): boolean {
  try {
    const wrapped = wrapDappAuthorizationPreimage(preimage, publicKey, networkPassphrase, 1);
    return xdr.SorobanAuthorizationEntry.fromXDR(wrapped, 'base64').credentials.type === 'sorobanCredentialsAddress';
  } catch {
    return false;
  }
}

export function extractDappAuthorizationSignature(
  original: string,
  signedEntry: string,
  publicKey: string,
  networkPassphrase: string,
  currentLedger: number,
): string {
  const unsigned = xdr.SorobanAuthorizationEntry.fromXDR(
    wrapDappAuthorizationPreimage(original, publicKey, networkPassphrase, currentLedger),
    'base64',
  ).toXdrObject();
  if (signedEntry.length > MAX_BASE64_LENGTH + 1024) throw new Error('invalid-authorization-signature');
  const parsed = xdr.SorobanAuthorizationEntry.fromXDR(signedEntry, 'base64');
  if (parsed.toXDR('base64') !== signedEntry) throw new Error('invalid-authorization-signature');
  const entry = parsed.toXdrObject();
  const credentials =
    entry.credentials.type === 1
      ? entry.credentials.address
      : entry.credentials.type === 2
        ? entry.credentials.addressV2
        : undefined;
  if (!credentials || entry.credentials.type !== unsigned.credentials.type)
    throw new Error('invalid-authorization-signature');
  const values = credentials.signature;
  if (values.type !== 16 || values.vec?.length !== 1) throw new Error('invalid-authorization-signature');
  const map = values.vec[0];
  if (map.type !== 17 || map.map?.length !== 2) throw new Error('invalid-authorization-signature');
  const keyEntry = map.map.find(({ key }) => key.type === 15 && key.sym.toString() === 'public_key')?.val;
  const signature = map.map.find(({ key }) => key.type === 15 && key.sym.toString() === 'signature')?.val;
  if (
    keyEntry?.type !== 13 ||
    signature?.type !== 13 ||
    signature.bytes.length !== 64 ||
    !Buffer.from(keyEntry.bytes).equals(Buffer.from(StrKey.decodeEd25519PublicKey(publicKey)))
  )
    throw new Error('invalid-authorization-signature');
  credentials.signature = xdr.ScVal.scvVec([]).toXdrObject();
  const reconstructed = xdr.SorobanAuthorizationEntry.fromXdrObject(entry).toXDR('base64');
  if (
    reconstructed !== xdr.SorobanAuthorizationEntry.fromXdrObject(unsigned).toXDR('base64') ||
    !Keypair.fromPublicKey(publicKey).verify(hash(Buffer.from(original, 'base64')), signature.bytes)
  )
    throw new Error('invalid-authorization-signature');
  return Buffer.from(signature.bytes).toString('base64');
}
