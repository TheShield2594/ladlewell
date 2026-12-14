import { t } from '$lib/i18n';

/** The name of a nutrition field, in the reader's language. */
export const nutrientLabel = (k: string): string =>
	(({ calories: t('Calories'), protein: t('Protein'), fat: t('Fat'), saturatedFat: t('Saturated fat'), carbohydrate: t('Carbs'), sugar: t('Sugar'), fiber: t('Fibre'), sodium: t('Sodium'), cholesterol: t('Cholesterol') }) as Record<string, string>)[k] ?? k;
