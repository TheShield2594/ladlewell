import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import PDFDocument from 'pdfkit';
import { describe, expect, it } from 'vitest';
import type { Recipe } from '$lib/types';
import { PdfError, pdfToText } from './pdf-text';

process.env.LADLEWELL_DATA = mkdtempSync(join(tmpdir(), 'ladlewell-test-'));
process.env.LADLEWELL_DB = join(process.env.LADLEWELL_DATA, 'test.db');
const { recipePdf } = await import('./pdf');
const { parseRecipeText } = await import('./text-recipe');

const made = (draw: (d: PDFKit.PDFDocument) => void, opts: PDFKit.PDFDocumentOptions = {}) =>
	new Promise<Uint8Array>((ok) => {
		const d = new PDFDocument(opts);
		const parts: Buffer[] = [];
		d.on('data', (b: Buffer) => parts.push(b)).on('end', () => ok(new Uint8Array(Buffer.concat(parts))));
		draw(d);
		d.end();
	});
const problem = (b: Uint8Array) => pdfToText(b).then(() => 'read', (e) => (e as PdfError).problem);

describe('reading a PDF', () => {
	it('gives a recipe back as lines the recipe reader sorts out', async () => {
		const pdf = await made((d) => {
			d.fontSize(20).text('Grandma’s scones').fontSize(12).moveDown().text('Serves 8').moveDown().text('Ingredients').text('350 g self-raising flour').text('85 g butter, cubed').moveDown();
			d.text('Method').text('1. Heat the oven to 220°C.').text('2. Rub the butter into the flour, then bake for 10 minutes.').moveDown().text('Page 1 of 1');
		});
		const d = parseRecipeText(await pdfToText(pdf));
		expect(d).toMatchObject({ name: 'Grandma’s scones', servings: 8 });
		expect(d.ingredients.map((i) => [i.quantity, i.unit, i.food])).toEqual([[350, 'g', 'self-raising flour'], [85, 'g', 'butter']]);
		expect(d.steps.map((s) => s.text)).toEqual(['Heat the oven to 220°C.', 'Rub the butter into the flour, then bake for 10 minutes.']);
	});
	it('reads the PDFs Ladlewell makes', async () => {
		const r = { name: 'Dal', description: '', servings: 4, ingredients: [{ quantity: 200, unit: 'g', food: 'lentils' }], steps: [{ text: 'Simmer the lentils until soft.' }], notes: [], tags: [], categories: [], tools: [], settings: {}, extras: {}, allergens: [], diet: 'vegan' } as unknown as Recipe;
		const text = await pdfToText(await recipePdf(r, { site: 'Test' }));
		for (const s of ['Dal', 'lentils', 'Simmer the lentils until soft.']) expect(text).toContain(s);
	});
	it('gives up on one that takes too long, and reads the next', async () => {
		const pdf = await made((d) => d.text('A recipe for scones, with jam'));
		expect(await pdfToText(pdf, 1).then(() => 'read', (e) => (e as PdfError).problem)).toBe('long');
		expect(await pdfToText(pdf)).toContain('scones');
	});
	it('says what is wrong with one it can’t read', async () => {
		expect(await problem(new TextEncoder().encode('hello'))).toBe('unreadable');
		expect(await problem(new TextEncoder().encode('%PDF-1.4 and then nothing'))).toBe('unreadable');
		expect(await problem(await made((d) => d.rect(0, 0, 100, 100).fill('red')))).toBe('scan');
		expect(await problem(await made((d) => d.text('A secret recipe for scones'), { userPassword: 'x' }))).toBe('locked');
		expect(await problem(await made((d) => { for (let i = 0; i < 13; i++) d.addPage().text('A page of a cookbook'); }))).toBe('long');
	});
});
