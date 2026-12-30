import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const srcRoot = path.join(root, 'src');
const sourceExtensions = new Set(['.js', '.jsx', '.ts', '.tsx']);

// New/reworked product surfaces are strict immediately. Legacy feature folders
// are added when that surface is deliberately migrated under the rewrite guide.
const strictPresentationScopes = [
  'src/app/navigation/',
  'src/app/readModels/',
  'src/app/network/',
  'src/ui/components/',
  'src/features/home/',
  'src/features/accounts/CopyAddressButton',
  'src/features/accounts/AccountsScreen',
  'src/features/accounts/AccountAvatarPreference',
  'src/features/settings/NetworkSettingsScreen',
  'src/features/settings/NetworkNodeHealth',
  'src/features/settings/NetworkManagement',
  'src/features/settings/NetworkSwitchModal',
  'src/features/settings/NetworkNodeEditor',
  'src/features/settings/NetworkNodeRow',
  'src/features/settings/PrivacySettingsScreen',
  'src/features/settings/SettingsHomeScreen',
  'src/features/security/SessionUnlockScreen/',
  'src/features/security/RecoveryManagement/',
  'src/features/security/SecuritySettingsScreen',
  'src/features/settings/SettingsSubpage',
  'src/features/settings/GeneralSettingsScreen',
  'src/features/settings/ThemeSettingsScreen/',
  'src/features/settings/SessionLogsScreen/',
  'src/features/valuation/',
  'src/features/settings/AdvancedSettingsScreen',
  'src/features/trustlines/',
  'src/features/swap/',
  'src/features/markets/',
  'src/features/assets/AssetPicker',
  'src/features/assets/ContractAssetsPanel',
  'src/features/assets/contractAssetStyles',
  'src/features/assets/assetPickerStyles',
  'src/features/assets/assetSelection',
  'src/features/assets/TokenAssetIcon',
  'src/features/assets/TokenAssetPair',
  'src/features/assets/tokenIconContext',
  'src/features/activity/',
  'src/features/contacts/',
  'src/features/dapps/',
  'src/features/request/',
  'src/features/exchange/',
];

const violations = [];

function isTestFile(relativePath) {
  return relativePath.includes('/__tests__/') || /\.(?:test|spec)\.[jt]sx?$/.test(relativePath);
}

function toPosix(value) {
  return value.split(path.sep).join('/');
}

function walk(directory) {
  if (!fs.existsSync(directory)) {
    return [];
  }

  const entries = fs.readdirSync(directory, { withFileTypes: true });
  return entries.flatMap(entry => {
    const absolutePath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      return walk(absolutePath);
    }
    return sourceExtensions.has(path.extname(entry.name)) ? [absolutePath] : [];
  });
}

function extractImportSources(sourceText) {
  const sources = new Set();
  const patterns = [
    /\b(?:import|export)\s+(?:type\s+)?(?:[^'";]+?\s+from\s+)?['"]([^'"]+)['"]/g,
    /\brequire\(\s*['"]([^'"]+)['"]\s*\)/g,
    /\bimport\(\s*['"]([^'"]+)['"]\s*\)/g,
  ];

  for (const pattern of patterns) {
    for (const match of sourceText.matchAll(pattern)) {
      sources.add(match[1]);
    }
  }

  return [...sources];
}

function importsLayer(filePath, importSource, layer) {
  if (importSource === `@${layer}` || importSource.startsWith(`@${layer}/`)) {
    return true;
  }
  if (!importSource.startsWith('.')) {
    return false;
  }

  const resolved = path.resolve(path.dirname(filePath), importSource);
  const layerRoot = path.join(srcRoot, layer);
  return resolved === layerRoot || resolved.startsWith(`${layerRoot}${path.sep}`);
}

function importsPackage(importSource, packageName) {
  return importSource === packageName || importSource.startsWith(`${packageName}/`);
}

function addViolation(relativePath, rule, detail) {
  violations.push({ relativePath, rule, detail });
}

function isStrictPresentationFile(relativePath) {
  return strictPresentationScopes.some(scope => relativePath.startsWith(scope));
}

function checkImports(filePath, relativePath, sourceText) {
  const imports = extractImportSources(sourceText);
  const testFile = isTestFile(relativePath);
  const isFeature = relativePath.startsWith('src/features/');
  const isProductionFeature = isFeature && !testFile;
  const isCapability = relativePath.startsWith('src/capabilities/');
  const isProductionCapability = isCapability && !testFile;
  const isUi = relativePath.startsWith('src/ui/');
  const isPlatform = relativePath.startsWith('src/platform/');
  const isProductionPlatform = isPlatform && !testFile;

  for (const importSource of imports) {
    if (importsPackage(importSource, 'react-native-navigation')) {
      addViolation(
        relativePath,
        'navigation-library-boundary',
        `imports ${importSource}; F0 requires React Navigation`,
      );
    }

    if (isProductionFeature) {
      if (importsLayer(filePath, importSource, 'platform')) {
        addViolation(relativePath, 'feature-platform-boundary', `imports ${importSource}`);
      }
      if (importsLayer(filePath, importSource, 'app')) {
        addViolation(relativePath, 'feature-app-boundary', `imports ${importSource}`);
      }
      if (importsPackage(importSource, 'realm') || importsPackage(importSource, '@stellar/stellar-sdk')) {
        addViolation(relativePath, 'feature-external-mechanism-boundary', `imports ${importSource}`);
      }
    }

    if (isCapability) {
      if (importsLayer(filePath, importSource, 'features') || importsLayer(filePath, importSource, 'ui')) {
        addViolation(relativePath, 'capability-presentation-boundary', `imports ${importSource}`);
      }
      if (
        importSource === 'react' ||
        importSource === 'react-native' ||
        importsPackage(importSource, 'realm') ||
        importsPackage(importSource, '@stellar/stellar-sdk')
      ) {
        addViolation(relativePath, 'capability-runtime-boundary', `imports ${importSource}`);
      }
      if (isProductionCapability && importsLayer(filePath, importSource, 'app')) {
        addViolation(relativePath, 'capability-app-boundary', `imports ${importSource}`);
      }
      if (isProductionCapability && importsLayer(filePath, importSource, 'platform')) {
        addViolation(relativePath, 'capability-platform-boundary', `imports ${importSource}`);
      }
    }

    if (isUi) {
      if (
        importsLayer(filePath, importSource, 'features') ||
        importsLayer(filePath, importSource, 'capabilities') ||
        importsLayer(filePath, importSource, 'platform')
      ) {
        addViolation(relativePath, 'ui-domain-boundary', `imports ${importSource}`);
      }
      if (importsPackage(importSource, 'realm') || importsPackage(importSource, '@stellar/stellar-sdk')) {
        addViolation(relativePath, 'ui-external-mechanism-boundary', `imports ${importSource}`);
      }
    }

    if (isProductionPlatform) {
      if (
        importsLayer(filePath, importSource, 'features') ||
        importsLayer(filePath, importSource, 'ui') ||
        importsLayer(filePath, importSource, 'app')
      ) {
        addViolation(relativePath, 'platform-product-boundary', `imports ${importSource}`);
      }
    }
  }

  if (
    (isProductionFeature || isCapability || isUi) &&
    /import\s*\{[^}]*\bNativeModules\b[^}]*\}\s*from\s*['"]react-native['"]/.test(sourceText)
  ) {
    addViolation(relativePath, 'native-modules-boundary', 'imports NativeModules from react-native');
  }
}

function checkStrictPresentation(relativePath, sourceText) {
  if (!isStrictPresentationFile(relativePath)) {
    return;
  }

  if (/\bvar\s+[A-Za-z_$]/.test(sourceText)) {
    addViolation(relativePath, 'declaration-style', 'uses var');
  }

  if (/style\s*=\s*\{\s*\{/.test(sourceText)) {
    addViolation(relativePath, 'inline-style', 'uses an inline style object');
  }

  if (relativePath.endsWith('.tsx') && /\bStyleSheet\.create\s*\(/.test(sourceText)) {
    addViolation(
      relativePath,
      'style-colocation',
      'creates a StyleSheet inside a component/screen file; move static styles to styles.ts',
    );
  }

  const isThemeImplementation = relativePath.startsWith('src/ui/theme/');
  if (!isThemeImplementation && /#[0-9a-fA-F]{3,8}\b|\brgba?\s*\(|\bhsla?\s*\(/.test(sourceText)) {
    addViolation(relativePath, 'raw-color-literal', 'contains a raw color literal outside ui/theme');
  }
}

function verifyNegativeFixture({ fixture, relativePath, expectedRule }) {
  const fixturePath = path.join(root, 'scripts', 'fixtures', 'architecture', fixture);
  const sourceText = fs.readFileSync(fixturePath, 'utf8');
  const before = violations.length;
  checkImports(path.join(root, relativePath), relativePath, sourceText);
  const produced = violations.splice(before);
  if (!produced.some(violation => violation.rule === expectedRule)) {
    addViolation(
      toPosix(path.relative(root, fixturePath)),
      'architecture-fixture-failed',
      `expected rule ${expectedRule} for ${relativePath}`,
    );
  }
}

if (!fs.existsSync(srcRoot)) {
  console.error('Architecture check failed: src/ directory not found.');
  process.exit(1);
}

if (fs.existsSync(path.join(srcRoot, 'services'))) {
  addViolation(
    'src/services',
    'global-services-layer',
    'global services layer is forbidden; use features/capabilities/platform',
  );
}

for (const filePath of walk(srcRoot)) {
  const relativePath = toPosix(path.relative(root, filePath));
  const sourceText = fs.readFileSync(filePath, 'utf8');
  checkImports(filePath, relativePath, sourceText);
  checkStrictPresentation(relativePath, sourceText);
}

for (const fixture of [
  {
    fixture: 'feature-imports-platform.txt',
    relativePath: 'src/features/fixture/BadFeature.ts',
    expectedRule: 'feature-platform-boundary',
  },
  {
    fixture: 'capability-imports-platform.txt',
    relativePath: 'src/capabilities/fixture/BadCapability.ts',
    expectedRule: 'capability-platform-boundary',
  },
  {
    fixture: 'capability-imports-stellar-sdk.txt',
    relativePath: 'src/capabilities/fixture/BadCapabilitySdk.ts',
    expectedRule: 'capability-runtime-boundary',
  },
  {
    fixture: 'platform-imports-app.txt',
    relativePath: 'src/platform/fixture/BadPlatform.ts',
    expectedRule: 'platform-product-boundary',
  },
]) {
  verifyNegativeFixture(fixture);
}

if (violations.length > 0) {
  console.error('Architecture/style guard found violations:');
  for (const violation of violations) {
    console.error(`- ${violation.relativePath}: [${violation.rule}] ${violation.detail}`);
  }
  process.exit(1);
}

console.log('Architecture/style guard passed.');
