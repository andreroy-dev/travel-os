/** Sample New Country data for the dev-only share card lab (spec 19). Outlines come from a bundled 25-country subset. */
import fixtureVisited from './geo/fixtureVisited.json';
import type { CountryFeature } from './geo/projection';
import type { NewCountryCard } from './types';

const OUTLINES = (fixtureVisited as unknown as { features: CountryFeature[] }).features;

const VISITED = ['PT', 'ES', 'FR', 'IT', 'DE', 'NL', 'BE', 'GB', 'IE', 'CH', 'AT', 'CZ', 'GR', 'HR', 'MA', 'TR', 'EG', 'HU', 'PL', 'DK', 'NO', 'IS', 'US', 'MX', 'JP'];

export const newCountryJapan: NewCountryCard = {
  countryCode: 'JP', countryName: 'Japan', ordinal: 25, month: 'April', year: 2026, firstCity: 'Tokyo',
  rarityPct: 11, visitedCodes: VISITED, status: 'verified', outlines: OUTLINES,
};

/** Edge case: a long name, more than 25 countries ("+N more" tile) and no rarity (under the traveller threshold). */
const newCountryBosnia: NewCountryCard = {
  countryCode: 'BA', countryName: 'Bosnia and Herzegovina', ordinal: 41, month: 'September', year: 2026, firstCity: 'Sarajevo',
  rarityPct: null,
  visitedCodes: [...VISITED, 'SE', 'FI', 'EE', 'LV', 'LT', 'SK', 'SI', 'RS', 'ME', 'AL', 'BG', 'RO', 'CY', 'MT', 'BA'],
  status: 'verified', outlines: OUTLINES,
};

export const NEW_COUNTRY_FIXTURES: { title: string; data: NewCountryCard }[] = [
  { title: 'Japan, country 25', data: newCountryJapan },
  { title: 'Bosnia, 41 countries, no rarity', data: newCountryBosnia },
];
