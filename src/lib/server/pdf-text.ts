import { getDocumentProxy } from 'unpdf';

/** A recipe is a page or two; a whole cookbook would only make a muddle of one recipe. */
export const MAX_PDF_PAGES = 12;
export const MAX_PDF_BYTES = 30 * 1024 * 1024;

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

/** The text of a PDF, line by line, for the recipe reader. */
export async function pdfToText(bytes: Uint8Array): Promise<string> {
	if (!isPdf(bytes) || bytes.length > MAX_PDF_BYTES) throw new PdfError(isPdf(bytes) ? 'long' : 'unreadable');
	let doc: Awaited<ReturnType<typeof getDocumentProxy>>;
	try {
		// A copy: the reader takes the bytes it's given with it.
		doc = await getDocumentProxy(bytes.slice(), { isEvalSupported: false, verbosity: 0 } as Parameters<typeof getDocumentProxy>[1]);
	} catch (e) {
		throw new PdfError((e as Error).name === 'PasswordException' ? 'locked' : 'unreadable');
	}
	try {
		if (doc.numPages > MAX_PDF_PAGES) throw new PdfError('long');
		const pages: string[] = [];
		for (let n = 1; n <= doc.numPages; n++) {
			const { items } = await (await doc.getPage(n)).getTextContent();
			pages.push(...linesOf(items.filter((i): i is typeof i & Piece => 'str' in i)).filter((l) => !/^(page\s+)?\d+(\s*(of|\/)\s*\d+)?$/i.test(l)));
		}
		const text = pages.join('\n').replace(/\n{3,}/g, '\n\n').trim();
		if (text.replace(/\s/g, '').length < 20) throw new PdfError('scan');
		return text;
	} catch (e) {
		throw e instanceof PdfError ? e : new PdfError('unreadable');
	} finally {
		await doc.loadingTask.destroy().catch(() => {});
	}
}
