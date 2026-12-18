import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { verifyAdapterFiles, verifyNativeFiles } from './verify-native-sdk.mjs';

test('rejects modified, missing, additional and substituted SDK files', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fresnica-integrity-'));
  try {
    fs.mkdirSync(path.join(root, 'SDK'));
    const binary = path.join(root, 'SDK/binary');
    fs.writeFileSync(binary, 'dummy-sdk');
    const pins = { 'SDK/binary': { sha256: crypto.createHash('sha256').update('dummy-sdk').digest('hex') } };
    verifyNativeFiles(root, pins);
    fs.writeFileSync(binary, 'changed-sdk');
    assert.throws(() => verifyNativeFiles(root, pins), /mismatch/);
    fs.unlinkSync(binary);
    assert.throws(() => verifyNativeFiles(root, pins));
    fs.writeFileSync(binary, 'dummy-sdk');
    fs.writeFileSync(path.join(root, 'SDK/extra'), 'extra');
    assert.throws(() => verifyNativeFiles(root, pins), /inventory/);
    fs.unlinkSync(path.join(root, 'SDK/extra'));
    fs.unlinkSync(binary);
    fs.symlinkSync('/outside/binary', binary);
    assert.throws(() => verifyNativeFiles(root, pins), /mismatch/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('requires the matching contract, exact per-platform output and its canonical digest', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fresnica-adapter-integrity-'));
  try {
    // Synthetic fixture digests from upstream 44dd42c's canonical manifest generator, not release binaries.
    const android = {fileName: 'fresnica-rn-adapter.aar', sha256: '2b9cc4a9db471dbe900f09fbe469af30efdd8a740f938e325120903fb274339d'};
    const apple = {fileName: 'FresnicaRNAdapter.xcframework', sha256: '9bcf0b6a891b7e6a83b6875723cb5b8fbfc36101ecad45216379859843b65ec5'};
    const manifest = {
      schemaVersion: 1, framework: 'react-native', frameworkVersion: '0.87.0', jsModuleName: 'FresnicaCore',
      fresnicaNativeSdkVersion: '0.6.0', adapterSourceVersion: '0.6.0', nativeBindingApiVersion: 5,
      protectedSoftwareTransactionSigningContract: 'fresnica-protected-software-transaction-signing-v1',
      protectedSorobanAuthorizationSigningContract: 'fresnica-protected-soroban-authorization-signing-v2',
      artifacts: {android, apple},
    };
    const write = data => fs.writeFileSync(path.join(root, 'adapter-manifest.json'), JSON.stringify(data));
    const verify = platform => verifyAdapterFiles(root, platform, '0.87.0');
    fs.writeFileSync(path.join(root, android.fileName), 'fixture-only');
    const xc = path.join(root, apple.fileName);
    fs.mkdirSync(path.join(xc, 'ios'), {recursive: true});
    fs.writeFileSync(path.join(xc, 'ios/binary'), 'fixture-only');
    fs.symlinkSync('ios/binary', path.join(xc, 'current'));
    write(manifest);
    // A self-consistent AAR and manifest cannot authorize an unreviewed build.
    assert.throws(() => verify('android'), /digest mismatch for pinned source revision/);
    write({...manifest, adapterSourceRevision: '0'.repeat(40)});
    assert.throws(() => verify('android'), /contract mismatch: adapterSourceRevision/);
    write(manifest);
    verify('apple');
    write({...manifest, adapterSourceVersion: '0.5.1'});
    assert.throws(() => verify('android'), /contract mismatch/);
    write({...manifest, artifacts: {apple}});
    assert.throws(() => verify('android'), /artifact missing/);
    write({...manifest, artifacts: {android: {...android, fileName: '../other.aar'}}});
    assert.throws(() => verify('android'), /artifact missing/);
    write(manifest);
    fs.appendFileSync(path.join(xc, 'ios/binary'), 'different build');
    assert.throws(() => verify('apple'), /digest mismatch/);
    fs.appendFileSync(path.join(root, android.fileName), 'different build');
    assert.throws(() => verify('android'), /Paired adapter output digest mismatch/);
    const replacement = fs.readFileSync(path.join(root, android.fileName));
    const sha256 = crypto.createHash('sha256').update(replacement).digest('hex');
    const pins = JSON.parse(fs.readFileSync(new URL('../config/native-sdk-integrity.json', import.meta.url)));
    write({...manifest, adapterSourceRevision: pins.adapterSourceRevision, artifacts: {android: {...android, sha256}}});
    assert.throws(() => verify('android'), /digest mismatch for pinned source revision/);
  } finally {
    fs.rmSync(root, {recursive: true, force: true});
  }
});
