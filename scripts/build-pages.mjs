import {cp, mkdir, readFile, readdir, writeFile} from 'node:fs/promises';

const source = new URL('../public/', import.meta.url);
const output = new URL('../dist/pages/', import.meta.url);
const {version} = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('package.json 需要有效的发布版本。');
await mkdir(output, {recursive: true});

for (const entry of await readdir(source, {withFileTypes: true})) {
  const inputFile = new URL(entry.name, source);
  if (entry.isDirectory() || entry.name.endsWith('.css')) {
    await cp(inputFile, new URL(entry.name, output), {recursive: entry.isDirectory()});
  } else if (entry.name.endsWith('.html') || entry.name.endsWith('.mjs')) {
    const content = await readFile(inputFile, 'utf8');
    const name = entry.name.replace(/\.mjs$/, '.js');
    const browserContent = content
      .replace('<html lang="zh-CN">', '<html lang="zh-CN" data-preview="online" data-version="' + version + '">')
      .replace(/(\.\/[-\w]+)\.mjs(?=['"])/g, '$1.js');
    await writeFile(new URL(name, output), browserContent);
  }
}

const release = {version, commit: process.env.GITHUB_SHA ?? null};
await writeFile(new URL('release.json', output), JSON.stringify(release) + '\n');
