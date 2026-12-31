/**
 * Whether this is one plain email address: no spaces, line breaks, brackets or second address, which a mail server
 * could read as something else. Whether it reaches anyone only a message to it can tell.
 */
// eslint-disable-next-line no-control-regex
export const isEmail = (s: string) => s.length <= 254 && /^[^\s@<>,;"\u0000-\u001f\u007f]+@[^\s@<>,;"\u0000-\u001f\u007f]+$/.test(s);
