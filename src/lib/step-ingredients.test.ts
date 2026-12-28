import { describe, expect, it } from 'vitest';
import { mentions } from './step-ingredients';

describe('ingredients a step mentions', () => {
	it.each([
		['Add the tomatoes and stock.', 'tomatoes', true],
		['Slice one tomato.', 'tomatoes', true],
		['Soften the onion in the oil.', 'olive oil', true],
		['Season with salt.', 'pepper', false],
		['Den Käse reiben.', 'Käse', true],
		['Den Ka\u0308se reiben.', 'K\u00e4se', true],
		['Das Öl erhitzen.', 'Öl', true],
		['Das Öl erhitzen.', 'EL Öl', true],
		['Ein Ei aufschlagen.', 'Ei', true],
		['Mit einem Löffel einrühren.', 'Ei', false],
		['Faire fondre la crème de marrons.', 'crème fraîche', true],
		['Faire bouillir de l’eau.', 'pomme de terre', false],
		['Нарізати цибулю.', 'цибулю', true],
		['玉ねぎを切る。', '玉ねぎ', true],
		['加入酱油。', '盐', false],
		['Stir.', '', false],
		['Stir.', '1/2', false]
	])('%s / %s: %s', (text, food, expected) => expect(mentions(text, food)).toBe(expected));
});
