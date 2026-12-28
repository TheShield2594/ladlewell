/**
 * Moves between pages that someone chose not to make, to keep what they typed. Every beforeNavigate callback runs
 * even after one of them cancels, so one that would leave by itself (a new version loads the page whole) looks here.
 */
export const stayed = new WeakSet<object>();
