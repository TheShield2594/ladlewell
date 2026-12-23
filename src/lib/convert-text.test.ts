import { describe, expect, it } from 'vitest';
import { convertText } from './convert-text';

const m = (s: string) => convertText(s, 'metric');
const u = (s: string) => convertText(s, 'us');

describe('amounts inside a sentence', () => {
	it('converts oven temperatures to numbers ovens have', () => {
		expect(m('Bake at 350°F for 20 minutes.')).toBe('Bake at 180 °C for 20 minutes.');
		expect(m('Heat to 400 degrees Fahrenheit')).toBe('Heat to 200 °C');
		expect(m('Heat to 350 to 375°F')).toBe('Heat to 180–190 °C');
		expect(m('oven to 425F.')).toBe('oven to 220 °C.');
		expect(u('Heat the oven to 180C.')).toBe('Heat the oven to 350 °F.');
		expect(u('Bake at 200 °C')).toBe('Bake at 400 °F');
	});
	it('keeps low temperatures exact', () => {
		expect(m('until it reads 145°F inside')).toBe('until it reads 63 °C inside');
		expect(u('sous vide at 54°C')).toBe('sous vide at 129 °F');
	});
	it('converts amounts and tin sizes', () => {
		expect(m('Stir in 2 cups of stock')).toBe('Stir in 475 ml of stock');
		expect(m('Add 1 1/2 cups water and 8 oz pasta')).toBe('Add 355 ml water and 225 g pasta');
		expect(m('Roll out to ½ inch thick')).toBe('Roll out to 1.5 cm thick');
		expect(m('a 9-inch tin')).toBe('a 23 cm tin');
		expect(u('a 23 cm tin, 2.5 cm deep')).toBe('a 9″ tin, 1″ deep');
		expect(m('add 1-2 cups water')).toBe('add 235–475 ml water');
		expect(u('Add 500 g flour')).toBe('Add 1 lb flour');
		expect(u('Pour in 250 ml milk')).toBe('Pour in 1 cup milk');
	});
	it('leaves what is already given both ways', () => {
		for (const s of ['Bake at 180°C/350°F.', 'Bake at 350°F (180°C).', '1 lb (450 g) beef', '450 g / 1 lb beef', '350°F or 180°C']) {
			expect(m(s)).toBe(s);
			expect(u(s)).toBe(s);
		}
	});
	it('leaves everything else alone', () => {
		for (const s of ['Simmer for 20 minutes, then rest 5.', 'Serve 4 to 6.', 'Add 2 tbsp oil', 'Step 2 C is next', 'Chop 3 large onions', 'Use 1 loaf']) {
			expect(m(s)).toBe(s);
			expect(u(s)).toBe(s);
		}
		expect(convertText('Bake at 350°F', 'original')).toBe('Bake at 350°F');
	});
	it('is unmoved by text already in the system asked for', () => {
		expect(m('Bake at 180°C with 200 g sugar')).toBe('Bake at 180°C with 200 g sugar');
	});
});
