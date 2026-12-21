/** Templates per share object. Only the Trip card is built so far; see docs/HANDOFF-share-cards.md for the rest. */
import { LEDGER_ZONE } from '../logic';
import type { ShareObject } from '../types';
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

export const TEMPLATES: Partial<Record<ShareObject, TemplateDef[]>> = { trip: TRIP_TEMPLATES };
