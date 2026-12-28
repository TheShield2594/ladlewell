import js from '@eslint/js';
import stylistic from '@stylistic/eslint-plugin';
import svelte from 'eslint-plugin-svelte';
import globals from 'globals';
import ts from 'typescript-eslint';
import svelteConfig from './svelte.config.js';

/** `npm run lint` looks for mistakes and the few things about layout that are fixed here; `npm run lint -- --fix` puts most right. */
export default ts.config(
	{ ignores: ['build/', '.svelte-kit/', '.verify/', 'data/', 'node_modules/'] },
	js.configs.recommended,
	...ts.configs.recommended,
	...svelte.configs.recommended,
	{
		languageOptions: { globals: { ...globals.browser, ...globals.node } },
		plugins: { '@stylistic': stylistic },
		rules: {
			// Spaces of every kind turn up in recipes, so the patterns and tests that clean them up have them too.
			'no-irregular-whitespace': ['error', { skipStrings: true, skipTemplates: true, skipRegExps: true, skipComments: true }],
			// Other apps' exports and web pages can hold anything.
			'@typescript-eslint/no-explicit-any': 'off',
			// A name that starts with _ says it isn't used.
			'@typescript-eslint/no-unused-vars': ['error', { args: 'after-used', argsIgnorePattern: '^_', varsIgnorePattern: '^_', destructuredArrayIgnorePattern: '^_', ignoreRestSiblings: true, caughtErrors: 'none' }],
			'@typescript-eslint/no-unused-expressions': ['error', { allowShortCircuit: true, allowTernary: true }],
			// The app is always served from the root of its address.
			'svelte/no-navigation-without-resolve': 'off',
			// A key is for lists that change while they're on the page; most here don't.
			'svelte/require-each-key': 'off',
			// {' '} keeps a space that Svelte would drop at the edge of a block.
			'svelte/no-useless-mustaches': 'off',
			// Many of these are never read by a template, or are replaced whole.
			'svelte/prefer-svelte-reactivity': 'off',
			'@stylistic/no-trailing-spaces': 'error',
			'@stylistic/no-mixed-spaces-and-tabs': ['error', 'smart-tabs'],
			'@stylistic/semi': 'error',
			'@stylistic/quotes': ['error', 'single', { avoidEscape: true, allowTemplateLiterals: 'always' }],
			'@stylistic/comma-dangle': ['error', 'never'],
			'@stylistic/eol-last': 'error',
			'@stylistic/no-multiple-empty-lines': ['error', { max: 1, maxEOF: 0 }]
		}
	},
	{ files: ['**/*.svelte', '**/*.svelte.ts'], languageOptions: { parserOptions: { parser: ts.parser, extraFileExtensions: ['.svelte'], svelteConfig } } }
);
