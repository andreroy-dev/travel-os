/** Templates per share object: trip cards, map, New Country and milestone badges so far; see docs/HANDOFF-share-cards.md for the rest. */
import { LEDGER_ZONE } from '../logic';
import type { Format, MapCard, MilestoneData, NewCountryCard } from '../types';
import { PassportStamp } from './country/PassportStamp';
import { Tally } from './country/Tally';
import { Unlock } from './country/Unlock';
import { Headline } from './milestone/Headline';
import { Ladder } from './milestone/Ladder';
import { Medal } from './milestone/Medal';
import { CompassStamp } from './map/CompassStamp';
import { CountryFill } from './map/CountryFill';
import { RouteLine } from './map/RouteLine';
import { Ledger } from './trip/Ledger';
import { RoutePoster } from './trip/RoutePoster';
import { Stopline } from './trip/Stopline';
import type { TemplateDef } from './types';

export const TRIP_TEMPLATES: TemplateDef[] = [
  {
    id: 'trip.ledger', name: 'Ledger', object: 'trip', zone: LEDGER_ZONE,
    slots: ['logo', 'title', 'map', 'stat1', 'stat2', 'stat3', 'stat4', 'photo'],
    supports: () => true,
    render: (p) => <Ledger {...p} />,
  },
  {
    id: 'trip.routePoster', name: 'Route Poster', object: 'trip', zone: { '9x16': 0.3, '4x5': 0.25, '1x1': 0.25 },
    slots: ['logo', 'title', 'photo', 'map', 'stat1', 'stat2', 'stat3', 'stat4'],
    supports: (d) => d.stops.filter((s) => s.lat != null).length >= 2,
    unsupportedNote: 'Needs 2 or more stops',
    render: (p) => <RoutePoster {...p} />,
  },
  {
    id: 'trip.stopline', name: 'Stopline', object: 'trip', zone: { '9x16': 0.35, '4x5': 0.25, '1x1': 0.2 },
    slots: ['logo', 'stat1', 'title', 'map', 'stat2', 'stat3', 'stat4', 'photo'],
    supports: (d) => d.stops.length >= 2,
    unsupportedNote: 'Needs 2 or more stops',
    render: (p) => <Stopline {...p} />,
  },
];

/** Map Sticker (spec 6.3). Transparent-first; the logo moves to a footer on clear backgrounds. */
const MAP_SLOTS: TemplateDef<MapCard>['slots'] = ['logo', 'map', 'stat1', 'stat2', 'stat3'];
const MAP_ZONE = { '9x16': 0.3, '4x5': 0.2, '1x1': 0.15 } as const;

export const MAP_TEMPLATES: TemplateDef<MapCard>[] = [
  {
    id: 'map.routeLine', name: 'Route Line', object: 'map', zone: MAP_ZONE, slots: MAP_SLOTS,
    supports: (d) => d.cities.length >= 1,
    unsupportedNote: 'Needs a city',
    render: (p) => <RouteLine {...p} />,
  },
  {
    id: 'map.countryFill', name: 'Country Fill', object: 'map', zone: MAP_ZONE, slots: MAP_SLOTS,
    supports: (d) => d.countries.length >= 1,
    unsupportedNote: 'Needs a country',
    render: (p) => <CountryFill {...p} />,
  },
  {
    id: 'map.compassStamp', name: 'Compass Stamp', object: 'map', zone: MAP_ZONE, slots: ['logo', 'map'],
    supports: (d) => d.cities.length >= 1,
    unsupportedNote: 'Needs a city',
    render: (p) => <CompassStamp {...p} />,
  },
];

const COUNTRY_ZONE = { '9x16': 0.62, '4x5': 0.6, '1x1': 0.58 } as const;
const always = () => true;

export const NEW_COUNTRY_TEMPLATES: TemplateDef<NewCountryCard>[] = [
  { id: 'newCountry.unlock', name: 'Unlock', object: 'newCountry', zone: COUNTRY_ZONE, slots: ['logo', 'badge', 'map', 'title', 'stat1'], supports: always, render: (p) => <Unlock {...p} /> },
  { id: 'newCountry.passportStamp', name: 'Passport Stamp', object: 'newCountry', zone: COUNTRY_ZONE, slots: ['logo', 'badge', 'title', 'stat1'], supports: always, render: (p) => <PassportStamp {...p} /> },
  { id: 'newCountry.tally', name: 'Tally', object: 'newCountry', zone: COUNTRY_ZONE, slots: ['logo', 'badge', 'map', 'title', 'stat1'], supports: always, render: (p) => <Tally {...p} /> },
];

const MILESTONE_ZONE: Record<Format, number> = { '9x16': 0.6, '4x5': 0.58, '1x1': 0.55 };

export const MILESTONE_TEMPLATES: TemplateDef<MilestoneData>[] = [
  { id: 'milestone.medal', name: 'Medal', object: 'badge', zone: MILESTONE_ZONE, slots: ['logo', 'badge', 'title', 'stat1'], supports: always, render: (p) => <Medal {...p} /> },
  { id: 'milestone.ladder', name: 'Ladder', object: 'badge', zone: MILESTONE_ZONE, slots: ['logo', 'title', 'badge'], supports: always, render: (p) => <Ladder {...p} /> },
  { id: 'milestone.headline', name: 'Headline', object: 'badge', zone: { '9x16': 0.3, '4x5': 0.3, '1x1': 0.3 }, slots: ['logo', 'stat1', 'title', 'badge'], supports: always, render: (p) => <Headline {...p} /> },
];

export interface TemplatesByObject {
  trip: TemplateDef[];
  map: TemplateDef<MapCard>[];
  newCountry: TemplateDef<NewCountryCard>[];
  milestone: TemplateDef<MilestoneData>[];
}

export const TEMPLATES: TemplatesByObject = { trip: TRIP_TEMPLATES, map: MAP_TEMPLATES, newCountry: NEW_COUNTRY_TEMPLATES, milestone: MILESTONE_TEMPLATES };
