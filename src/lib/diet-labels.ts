import { t } from '$lib/i18n';
import type { Allergen, Diet } from '$lib/diet';

/** Allergen and diet names in the reader's language. */
export const allergenLabel = (a: Allergen): string =>
	({
		gluten: t('Gluten'), crustaceans: t('Crustaceans'), eggs: t('Eggs'), fish: t('Fish'), peanuts: t('Peanuts'), soy: t('Soy'), milk: t('Milk'),
		nuts: t('Tree nuts'), celery: t('Celery'), mustard: t('Mustard'), sesame: t('Sesame'), sulphites: t('Sulphites'), lupin: t('Lupin'), molluscs: t('Molluscs')
	})[a];

export const dietLabel = (d: Diet): string => ({ vegan: t('Vegan'), vegetarian: t('Vegetarian'), pescatarian: t('Pescatarian'), meat: t('Has meat') })[d];
