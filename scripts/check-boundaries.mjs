import { posix as path } from 'node:path';
import ts from 'typescript';

// npm runs scripts from the repo root. Match Vite's root URLs and @shared alias.
function localPath(file, specifier) {
  const [name] = specifier.split(/[?#]/);
  if (name.startsWith('.')) return path.join(path.dirname(file), name);
  if (name.startsWith('/')) return path.normalize(name).slice(1);
  if (name.startsWith('@shared/')) return path.join('shared', name.slice('@shared/'.length));
}

for (const root of ['games', 'shared']) {
  for (const file of ts.sys.readDirectory(root, ['.ts'])) {
    const owner = root === 'games' ? file.split('/')[1] : null;
    const source = ts.sys.readFile(file);
    for (const { fileName, pos } of ts.preProcessFile(source).importedFiles) {
      const target = localPath(file, fileName);
      if (!target?.startsWith('games/') || target.split('/')[1] === owner) continue;
      const line = source.slice(0, pos).split('\n').length;
      console.error(`${file}:${line} cannot import ${fileName}. Keep game internals private.`);
      process.exitCode = 1;
    }
  }
}
