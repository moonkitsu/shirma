import fs from 'node:fs';
const root = new URL('../', import.meta.url);
globalThis.window = globalThis;
for (const f of ['engine.js', 'story.js']) (0, eval)(fs.readFileSync(new URL(f, root), 'utf8'));
export const { ENGINE, STORY } = globalThis;
export const nodes = ENGINE.parse(STORY.text);
