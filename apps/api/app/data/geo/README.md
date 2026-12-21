# Country outlines for share cards

`countries-50m.geojson` holds simplified Natural Earth 1:50m admin-0 country outlines, one
feature per ISO 3166-1 alpha-2 code in `../countries.json`. Each feature's `id` is the code and
its properties are only `code` and `name`. It is served by `GET /api/v1/geo/countries`.

Source: Natural Earth (public domain, naturalearthdata.com), via the `world-atlas` npm package
v2 (`countries-50m.json`, ISC licence). Built with `topojson-simplify` (`quantile` 0.6),
`topojson-client` and `i18n-iso-countries` (numeric to alpha-2 codes), coordinates rounded to
3 decimals. Northern Cyprus is merged into CY and Somaliland into SO; Kosovo, the Indian Ocean
Territories and the Siachen Glacier are left out (no code in `countries.json`).

The app ships the 110m land layer itself (`apps/mobile/features/shareCards/geo/land-110m.json`,
same source, coordinates rounded to 2 decimals).
