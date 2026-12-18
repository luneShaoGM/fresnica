import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pins = JSON.parse(fs.readFileSync(path.join(root, 'config/native-sdk-integrity.json'), 'utf8'));

export function verifyNativeFiles(directory, expected) {
  const actual = new Map();
  function walk(relative) {
    const absolute = path.join(directory, relative);
    const info = fs.lstatSync(absolute);
    if (info.isSymbolicLink()) actual.set(relative, { symlink: fs.readlinkSync(absolute) });
    else if (info.isDirectory()) {
      for (const child of fs.readdirSync(absolute).sort()) walk(path.posix.join(relative, child));
    } else if (info.isFile()) {
      actual.set(relative, { sha256: crypto.createHash('sha256').update(fs.readFileSync(absolute)).digest('hex') });
    } else throw new Error(`Unsupported SDK entry: ${relative}`);
  }
  // Visit only the pinned SDK roots, never adapter or unrelated download files.
  for (const name of new Set(Object.keys(expected).map(entry => entry.split('/')[0]))) walk(name);
  if (actual.size !== Object.keys(expected).length) throw new Error('Unexpected SDK file inventory');
  for (const [name, value] of Object.entries(expected)) {
    if (JSON.stringify(actual.get(name)) !== JSON.stringify(value)) throw new Error(`SDK integrity mismatch: ${name}`);
  }
}

// Verify the actual consumer-built output, not just the version strings in its manifest.
// The Apple directory digest uses the canonical RN adapter manifest wire format.
export function verifyAdapterFiles(directory, platform, frameworkVersion) {
  const expected = {
    schemaVersion: 1, framework: 'react-native', frameworkVersion, jsModuleName: 'FresnicaCore',
    fresnicaNativeSdkVersion: pins.version, adapterSourceVersion: pins.version,
    nativeBindingApiVersion: pins.nativeBindingApiVersion,
    protectedSoftwareTransactionSigningContract: pins.protectedSoftwareTransactionSigningContract,
    protectedSorobanAuthorizationSigningContract: pins.protectedSorobanAuthorizationSigningContract,
  };
  const manifest = JSON.parse(fs.readFileSync(path.join(directory, 'adapter-manifest.json'), 'utf8'));
  for (const [field, value] of Object.entries(expected)) {
    if (manifest[field] !== value) throw new Error(`Adapter contract mismatch: ${field}`);
  }
  const name = {android: 'fresnica-rn-adapter.aar', apple: 'FresnicaRNAdapter.xcframework'}[platform];
  const record = manifest.artifacts?.[platform];
  if (!name || record?.fileName !== name) throw new Error('Paired adapter artifact missing');
  const output = path.join(directory, name);
  const hash = crypto.createHash('sha256');
  const walk = relative => {
    const entry = path.join(output, relative);
    const stat = fs.lstatSync(entry);
    if (stat.isDirectory()) {
      hash.update(`directory\0${relative}\0`);
      for (const child of fs.readdirSync(entry).sort()) walk(path.posix.join(relative, child));
    } else if (stat.isFile()) {
      hash.update(`file\0${relative}\0`);
      hash.update(fs.readFileSync(entry));
    } else if (stat.isSymbolicLink()) hash.update(`symlink\0${relative}\0${fs.readlinkSync(entry)}\0`);
    else throw new Error('Unexpected adapter artifact entry');
  };
  if (platform === 'apple' && fs.lstatSync(output).isDirectory()) walk('');
  else if (platform === 'android' && fs.lstatSync(output).isFile()) hash.update(fs.readFileSync(output));
  else throw new Error('Unexpected adapter artifact type');
  const digest = hash.digest('hex');
  if (digest !== record.sha256) throw new Error('Paired adapter output digest mismatch');
  if (platform === 'android') {
    // The 0.6.0 generator omits the revision. Only the repository pin binds the AAR to source.
    const revision = pins.adapterSourceRevision;
    if (Object.hasOwn(manifest, 'adapterSourceRevision') && manifest.adapterSourceRevision !== revision) {
      throw new Error('Adapter contract mismatch: adapterSourceRevision');
    }
    if (!/^[0-9a-f]{40}$/.test(revision) || digest !== pins.androidAdapterSha256ByRevision?.[revision]) {
      throw new Error('Android adapter digest mismatch for pinned source revision');
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const platform = process.argv[2];
    if (!['android', 'apple'].includes(platform)) throw new Error('Expected android or apple');
    verifyNativeFiles(path.join(root, 'vendor/fresnica/native'), pins[platform]);
    if (process.argv[3] === '--with-adapter') {
      const rn = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).dependencies['react-native'];
      verifyAdapterFiles(path.join(root, 'vendor/fresnica/adapter/react-native'), platform, rn);
    }
    console.log(`Fresnica Native SDK ${pins.version} ${platform}: pinned integrity verified`);
  } catch (error) {
    console.error(`${error.message}. Restore the exact pinned SDK; see vendor/fresnica/README.md.`);
    process.exitCode = 1;
  }
}
