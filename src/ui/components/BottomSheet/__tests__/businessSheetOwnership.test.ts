import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

it('routes actual business AppModal sheets through exactly one shared presentation owner', () => {
  const root = process.cwd();
  const owners: string[] = [];
  const walk = (dir: string) => {
    for (const item of readdirSync(dir, { withFileTypes: true })) {
      if (item.name === '__tests__') continue;
      const file = join(dir, item.name);
      if (item.isDirectory()) walk(file);
      else if (item.name.endsWith('.tsx')) {
        const source = readFileSync(file, 'utf8');
        if (/<AppModal\b[^>]*\bpresentation="sheet"/.test(source)) owners.push(relative(root, file));
      }
    }
  };
  walk(join(root, 'src'));
  expect(owners).toEqual(['src/ui/components/BottomSheet/BottomSheet.tsx']);
});
