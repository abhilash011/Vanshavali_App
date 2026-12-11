import { readFile, mkdir, writeFile } from 'node:fs/promises';
const source = new URL('./icons.json', import.meta.url);
const output = new URL('./svg/', import.meta.url);
const icons = JSON.parse(await readFile(source, 'utf8'));

await mkdir(output, { recursive: true });
for (const [name, paths] of Object.entries(icons)) {
  const filename = name.replace(/[A-Z]/g, (letter) => '-' + letter.toLowerCase());
  const drawing = paths.map((path) => `  <path d="${path}"/>`).join('\n');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">\n${drawing}\n</svg>\n`;
  await writeFile(new URL(`${filename}.svg`, output), svg);
}
