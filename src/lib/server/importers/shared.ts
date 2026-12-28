/** Small readers the importers share. */
import { findTimer } from '$lib/parse';
import type { Step } from '$lib/types';

/** The lines of a text, trimmed, without the empty ones. */
export const lines = (s: unknown) => String(s ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
/** Names without repeats or empty ones. */
export const uniq = (xs: string[]) => [...new Set(xs.map((x) => x.trim()).filter(Boolean))];
/** A step with the timer its text mentions. */
export const toStep = (text: string, section: string | null = null): Step => ({ section, text, timerSeconds: findTimer(text) });
