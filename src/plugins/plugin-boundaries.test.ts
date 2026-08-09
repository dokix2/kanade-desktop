import { readFileSync, readdirSync } from 'node:fs';
import { dirname, extname, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const pluginsRoot = resolve('src/plugins');

describe('plugin dependency boundaries', () => {
  it('does not let a feature plugin import another feature plugin directly', () => {
    const violations: string[] = [];
    for (const file of walk(pluginsRoot)) {
      if (!['.ts', '.tsx'].includes(extname(file)) || file.includes('.test.')) continue;
      const ownPlugin = relative(pluginsRoot, file).split('/')[0];
      const source = readFileSync(file, 'utf8');
      for (const match of source.matchAll(/from\s+['"]([^'"]+)['"]/g)) {
        const specifier = match[1];
        if (!specifier.startsWith('.')) continue;
        const imported = resolve(dirname(file), specifier);
        const importedRelative = relative(pluginsRoot, imported);
        if (importedRelative.startsWith('..')) continue;
        const targetPlugin = importedRelative.split('/')[0];
        if (targetPlugin !== ownPlugin) {
          violations.push(
            `${relative(pluginsRoot, file)} imports ${targetPlugin} via ${specifier}`,
          );
        }
      }
    }

    expect(violations).toEqual([]);
  });
});

function walk(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = resolve(directory, entry.name);
    return entry.isDirectory() ? walk(path) : [path];
  });
}
