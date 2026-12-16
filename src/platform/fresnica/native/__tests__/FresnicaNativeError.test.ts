import {
  FresnicaNativeError,
  normalizeFresnicaNativeError,
} from '../FresnicaNativeError';

describe('normalizeFresnicaNativeError', () => {
  it('preserves a canonical Fresnica bridge error code', () => {
    const source = {
      code: 'system-auth-invalidated',
      message: 'Biometric enrollment changed',
    };

    const error = normalizeFresnicaNativeError(source);

    expect(error).toBeInstanceOf(FresnicaNativeError);
    expect(error.code).toBe('system-auth-invalidated');
    expect(error.message).toBe('Biometric enrollment changed');
    expect(error.cause).toBe(source);
  });

  it.each([
    ['system-auth-locked-out', 'system-auth-locked-out'],
    ['system-auth-failed', 'system-auth-failed'],
    ['user-cancel', 'user-cancel'],
    ['system-auth-lockout', 'native-error'],
  ])('retains SDK 0.5.2 outcome %s without inferring a lockout from a generic error', (code, expected) => {
    expect(normalizeFresnicaNativeError({ code }).code).toBe(expected);
  });

  it('preserves the SEP-53 signature validation category', () => {
    const error = normalizeFresnicaNativeError({
      code: 'invalid-message-signature',
      message: 'Invalid message signature',
    });

    expect(error.code).toBe('invalid-message-signature');
  });

  it('normalizes user cancellation without losing the cancellation category', () => {
    const error = normalizeFresnicaNativeError({
      code: 'user-cancel',
      message: 'Canceled',
    });

    expect(error.code).toBe('user-cancel');
  });

  it('falls back to native-error for unknown bridge failures', () => {
    const source = new Error('Unexpected failure');

    const error = normalizeFresnicaNativeError(source);

    expect(error.code).toBe('native-error');
    expect(error.message).toBe('Unexpected failure');
    expect(error.cause).toBe(source);
  });
});
