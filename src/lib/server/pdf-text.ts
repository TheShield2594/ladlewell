import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { MAX_PASTE, MAX_PDF_BYTES } from '$lib/limits';
import { oneAtATime } from './limiter';

/** A recipe is a page or two; a whole cookbook would only make a muddle of one recipe. */
export const MAX_PDF_PAGES = 12;

export type PdfProblem = 'unreadable' | 'locked' | 'scan' | 'long';
/** Why a PDF gave no text; the page says it in the reader's language. */
export class PdfError extends Error {
	constructor(readonly problem: PdfProblem) {
		super(problem);
	}
}

export const isPdf = (b: Uint8Array) => Buffer.from(b.subarray(0, 1024)).includes('%PDF-');

interface Piece { str: string; transform: number[]; width: number; height: number }

/** Puts a page's scattered pieces of text back into lines, with an empty line where the page leaves a gap. */
export function linesOf(pieces: Piece[]): string[] {
	const lines: string[] = [];
	let line = '';
	let at: { y: number; end: number; size: number } | null = null;
	for (const p of pieces) {
		if (!p.str) continue;
		const [x, y] = [p.transform[4], p.transform[5]];
		const size: number = p.height || Math.abs(p.transform[3]) || at?.size || 10;
		if (at && Math.abs(at.y - y) > Math.max(size, at.size) * 0.5) {
			lines.push(line.trim());
			// Down by more than a line and a half is a new paragraph; up is the next column.
			if (at.y - y > Math.max(size, at.size) * 1.9 || y > at.y) lines.push('');
			line = '';
		} else if (at && line && !/\s$/.test(line) && !/^\s/.test(p.str) && x - at.end > size * 0.15) line += ' ';
		line += p.str;
		at = { y, end: x + p.width, size };
	}
	if (line.trim()) lines.push(line.trim());
	return lines;
}

/** How long a file may take, and how much text it may hold. Real recipes take a moment. */
const MAX_MS = 20_000;
const MAX_PIECES = 200_000;

/**
 * Reads the file on a thread of its own: a small one can unpack to a great deal of work, which would hold up everyone
 * here, and there it can be stopped. As text, since a build has no file for it.
 */
const READER = `
const { parentPort, workerData } = require('node:worker_threads');
(async () => {
	const { getDocumentProxy } = await import(workerData.unpdf);
	let doc;
	try {
		doc = await getDocumentProxy(workerData.bytes, { isEvalSupported: false, verbosity: 0 });
	} catch (e) {
		return { problem: e.name === 'PasswordException' ? 'locked' : 'unreadable' };
	}
	if (doc.numPages > workerData.maxPages) return { problem: 'long' };
	const pages = [];
	let left = workerData.maxPieces;
	for (let n = 1; n <= doc.numPages; n++) {
		const { items } = await (await doc.getPage(n)).getTextContent();
		if ((left -= items.length) < 0) return { problem: 'long' };
		pages.push(items.filter((i) => 'str' in i).map(({ str, transform, width, height }) => ({ str, transform, width, height })));
	}
	return { pages };
})().then((a) => parentPort.postMessage(a), () => parentPort.postMessage({ problem: 'unreadable' }));
`;

function readPages(bytes: Uint8Array, ms: number): Promise<{ pages?: Piece[][]; problem?: PdfProblem }> {
	return new Promise((done) => {
		const worker = new Worker(READER, {
			eval: true,
			env: {},
			workerData: { bytes, unpdf: pathToFileURL(createRequire(import.meta.url).resolve('unpdf')).href, maxPages: MAX_PDF_PAGES, maxPieces: MAX_PIECES },
			resourceLimits: { maxOldGenerationSizeMb: 512 }
		});
		const end = (answer: { pages?: Piece[][]; problem?: PdfProblem }) => {
			clearTimeout(timer);
			done(answer);
			void worker.terminate();
		};
		const timer = setTimeout(() => end({ problem: 'long' }), ms);
		worker.once('message', end);
		// Out of memory, or it couldn't start.
		worker.once('error', () => end({ problem: 'unreadable' }));
		worker.once('exit', () => end({ problem: 'unreadable' }));
	});
}

/** The text of a PDF, line by line, for the recipe reader. */
export async function pdfToText(bytes: Uint8Array, ms = MAX_MS): Promise<string> {
	if (!isPdf(bytes) || bytes.length > MAX_PDF_BYTES) throw new PdfError(isPdf(bytes) ? 'long' : 'unreadable');
	const { pages, problem } = await oneAtATime('pdf', () => readPages(bytes, ms));
	if (!pages) throw new PdfError(problem ?? 'unreadable');
	const text = pages.flatMap((p) => linesOf(p).filter((l) => !/^(page\s+)?\d+(\s*(of|\/)\s*\d+)?$/i.test(l))).join('\n').replace(/\n{3,}/g, '\n\n').trim();
	if (text.length > MAX_PASTE) throw new PdfError('long');
	if (text.replace(/\s/g, '').length < 20) throw new PdfError('scan');
	return text;
}
