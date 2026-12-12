#!/usr/bin/env node
// Lists translation keys used in the code and what each catalog is missing.
//   node scripts/i18n.mjs              summary
//   node scripts/i18n.mjs --missing de  missing keys for one language, as JSON (a new language: every key)
//   node scripts/i18n.mjs --prune       drop catalog entries no longer used
//   node scripts/i18n.mjs --check       exit 1 if any catalog is missing a key (CI)
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('../src', import.meta.url).pathname;
const dir = join(root, 'lib/i18n');
const files = [];
(function walk(d) {
	for (const f of readdirSync(d)) {
		const p = join(d, f);
		if (statSync(p).isDirectory()) walk(p);
		else if (/\.(svelte|ts)$/.test(f) && !f.endsWith('.test.ts') && !p.startsWith(dir)) files.push(p);
	}
})(root);

// t('…'), t("…"), tn('…', '…', n), also t(`…`) without ${}
const str = String.raw`'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"|\x60((?:[^\x60\\$]|\\.)*)\x60`;
// translate(lang, '…') on the server: skip the first argument.
const call = new RegExp(String.raw`\b(?:tn?\(|translate\([^,()]*(?:\([^()]*\))?[^,()]*,)\s*(?:${str})(?:\s*,\s*(?:${str}))?`, 'g');
const keys = new Map();
for (const f of files) {
	const src = readFileSync(f, 'utf8');
	for (const m of src.matchAll(call)) {
		const isTn = m[0].startsWith('tn(');
		const found = [m[1] ?? m[2] ?? m[3], isTn ? (m[4] ?? m[5] ?? m[6]) : undefined].filter((x) => x !== undefined);
		for (const k of found) {
			const key = k.replace(/\\(['"`\\])/g, '$1').replace(/\\n/g, '\n');
			if (!keys.has(key)) keys.set(key, f.replace(root + '/', ''));
		}
	}
}

const langs = readdirSync(dir).filter((f) => /^[a-z]{2}\.json$/.test(f)).map((f) => f.slice(0, 2));
const args = process.argv.slice(2);
if (args[0] === '--missing') {
	if (!/^[a-z]{2}$/.test(args[1] ?? '')) {
		console.error(`Usage: node scripts/i18n.mjs --missing <language code, e.g. ${langs.join('|')}>`);
		process.exit(2);
	}
	// A language without a catalog yet needs every key.
	const path = join(dir, `${args[1]}.json`);
	const cat = langs.includes(args[1]) ? JSON.parse(readFileSync(path, 'utf8')) : {};
	console.log(JSON.stringify([...keys.keys()].filter((k) => !cat[k]), null, 1));
} else if (args[0] === '--keys') {
	console.log(JSON.stringify([...keys.keys()], null, 1));
} else {
	console.log(`${keys.size} keys in ${files.length} files`);
	let incomplete = false;
	for (const l of langs) {
		const path = join(dir, `${l}.json`);
		const cat = JSON.parse(readFileSync(path, 'utf8'));
		const missing = [...keys.keys()].filter((k) => !cat[k]);
		const unused = Object.keys(cat).filter((k) => !keys.has(k));
		console.log(`${l}: ${keys.size - missing.length}/${keys.size} translated${unused.length ? `, ${unused.length} unused` : ''}`);
		if (missing.length) {
			incomplete = true;
			if (args[0] === '--check') console.log(missing.map((k) => `  missing: ${JSON.stringify(k)}`).join('\n'));
		}
		if (args[0] === '--prune' && unused.length) {
			for (const k of unused) delete cat[k];
			writeFileSync(path, JSON.stringify(cat, null, '\t') + '\n');
		}
	}
	if (args[0] === '--check' && incomplete) {
		console.error('Some translations are missing. Add them to src/lib/i18n/<lang>.json.');
		process.exit(1);
	}
}
