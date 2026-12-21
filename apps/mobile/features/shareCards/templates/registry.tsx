/** Templates per share object: trip cards, map, New Country, milestone badges and Travel Wrapped; see docs/HANDOFF-share-cards.md for the rest. */
import { LEDGER_ZONE } from '../logic';
import type { Format, MapCard, MilestoneData, NewCountryCard, WrappedData } from '../types';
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
import { BigNumber } from './wrapped/BigNumber';
import { Chart } from './wrapped/Chart';
import { Spotlight } from './wrapped/Spotlight';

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

/** Travel Wrapped (spec 6.6): each template draws a series of 4 cards, picked with `card`. */
const WRAPPED_ZONE: Record<Format, number> = { '9x16': 0.6, '4x5': 0.55, '1x1': 0.5 };

export const WRAPPED_TEMPLATES: TemplateDef<WrappedData>[] = [
  { id: 'wrapped.bigNumber', name: 'Big Number', object: 'wrapped', zone: { '9x16': 0.3, '4x5': 0.3, '1x1': 0.3 }, slots: ['logo', 'title', 'stat1'], supports: always, render: (p) => <BigNumber {...p} /> },
  { id: 'wrapped.spotlight', name: 'Spotlight', object: 'wrapped', zone: WRAPPED_ZONE, slots: ['logo', 'photo', 'title', 'stat1'], supports: always, render: (p) => <Spotlight {...p} /> },
  { id: 'wrapped.chart', name: 'Chart', object: 'wrapped', zone: { '9x16': 0.2, '4x5': 0.2, '1x1': 0.2 }, slots: ['logo', 'title', 'map'], supports: always, render: (p) => <Chart {...p} /> },
];

export interface TemplatesByObject {
  trip: TemplateDef[];
  map: TemplateDef<MapCard>[];
  newCountry: TemplateDef<NewCountryCard>[];
  milestone: TemplateDef<MilestoneData>[];
  wrapped: TemplateDef<WrappedData>[];
}

export const TEMPLATES: TemplatesByObject = { trip: TRIP_TEMPLATES, map: MAP_TEMPLATES, newCountry: NEW_COUNTRY_TEMPLATES, milestone: MILESTONE_TEMPLATES, wrapped: WRAPPED_TEMPLATES };
