/**
 * Route actions read their forms through this: `const f = await form(request)` parses the
 * body once and hands back readers for the coercions the actions used to repeat by hand.
 * `get` stays for the raw comparisons the readers can't express.
 */
export async function form(request: Request) {
	const data = await request.formData();
	return {
		/** The raw entry: a string, a File, or null when the field wasn't sent. */
		get: (k: string): FormDataEntryValue | null => data.get(k),
		/** The entry as a string, '' when the field wasn't sent. */
		text: (k: string): string => String(data.get(k) ?? ''),
		/** The entry as a string, trimmed. */
		trimmed: (k: string): string => String(data.get(k) ?? '').trim(),
		/** A checkbox: a form posts 'on' when it's checked and nothing when it isn't. */
		on: (k: string): boolean => data.get(k) === 'on',
		/** The entry as Number() reads it: 0 when absent, NaN when it isn't a number. */
		num: (k: string): number => Number(data.get(k)),
		/** Every entry of a repeated field, trimmed; empty entries dropped. */
		list: (k: string): string[] => data.getAll(k).map((v) => String(v ?? '').trim()).filter(Boolean),
		/** The uploaded file, or null when the field wasn't sent, isn't a file or is empty. */
		file: (k: string): File | null => {
			const v = data.get(k);
			return v instanceof File && v.size > 0 ? v : null;
		},
		/** Every uploaded file, skipping entries that aren't non-empty files. */
		files: (k: string): File[] => data.getAll(k).filter((v): v is File => v instanceof File && v.size > 0)
	};
}

/** What form hands back, for helpers that take one (a route's household picker, say). */
export type Fields = Awaited<ReturnType<typeof form>>;
