/**
 * Where things are on the onboarding map.
 *
 * `project()` must stay the same as the projection in scripts/make-world-dots.py, which draws
 * assets/images/world-dots.png. Coordinates are approximate on purpose: they only place a pin.
 */

const TOP = 80;
const BOTTOM = -56;

/** Height of the map image divided by its width. */
export const MAP_ASPECT = 1729 / 3000;

/** A place on the map. Both axes are measured in map widths, so distances are even in x and y. */
export type MapPoint = { x: number; y: number };

const merc = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));

export function project(lon: number, lat: number): MapPoint {
  const top = merc(TOP);
  return { x: (lon + 180) / 360, y: ((top - merc(lat)) / (top - merc(BOTTOM))) * MAP_ASPECT };
}

/** Country code to "City,lon,lat" entries. The first city is used when a place in that country is not listed. */
const CITIES: Record<string, string> = {
  AR: 'Buenos Aires,-58.4,-34.6|Córdoba,-64.2,-31.4|Mendoza,-68.8,-32.9|Bariloche,-71.3,-41.1|Salta,-65.4,-24.8|Ushuaia,-68.3,-54.8',
  AU: 'Sydney,151.2,-33.9|Melbourne,145,-37.8|Brisbane,153,-27.5|Perth,115.9,-32|Adelaide,138.6,-34.9|Gold Coast,153.4,-28|Canberra,149.1,-35.3|Cairns,145.8,-16.9|Hobart,147.3,-42.9|Darwin,130.8,-12.5',
  AT: 'Vienna,16.4,48.2|Salzburg,13,47.8|Innsbruck,11.4,47.3|Graz,15.4,47.1|Linz,14.3,48.3',
  BE: 'Brussels,4.4,50.8|Antwerp,4.4,51.2|Liège,5.6,50.6|Ghent,3.7,51.1',
  BR: 'São Paulo,-46.6,-23.6|Rio de Janeiro,-43.2,-22.9|Brasília,-47.9,-15.8|Salvador,-38.5,-13|Fortaleza,-38.5,-3.7|Recife,-34.9,-8.1|Belo Horizonte,-43.9,-19.9|Porto Alegre,-51.2,-30|Curitiba,-49.3,-25.4|Florianópolis,-48.5,-27.6',
  KH: 'Phnom Penh,104.9,11.6|Siem Reap,103.9,13.4|Sihanoukville,103.5,10.6',
  CA: 'Toronto,-79.4,43.7|Vancouver,-123.1,49.3|Montreal,-73.6,45.5|Calgary,-114.1,51|Ottawa,-75.7,45.4|Edmonton,-113.5,53.5|Winnipeg,-97.1,49.9|Halifax,-63.6,44.6|Quebec City,-71.2,46.8|Victoria,-123.4,48.4',
  CL: 'Santiago,-70.7,-33.4|Valparaíso,-71.6,-33|Punta Arenas,-70.9,-53.2|Antofagasta,-70.4,-23.7|Puerto Montt,-72.9,-41.5',
  CN: "Beijing,116.4,39.9|Shanghai,121.5,31.2|Guangzhou,113.3,23.1|Shenzhen,114.1,22.5|Chengdu,104.1,30.7|Hangzhou,120.2,30.3|Xi'an,108.9,34.3|Chongqing,106.6,29.6|Wuhan,114.3,30.6|Kunming,102.7,25",
  CO: 'Bogotá,-74.1,4.7|Medellín,-75.6,6.2|Cartagena,-75.5,10.4|Cali,-76.5,3.5|Barranquilla,-74.8,11',
  CR: 'San José,-84.1,9.9|Liberia,-85.4,10.6|Limón,-83,10',
  HR: 'Zagreb,16,45.8|Split,16.4,43.5|Dubrovnik,18.1,42.7|Zadar,15.2,44.1|Pula,13.8,44.9|Rijeka,14.4,45.3',
  CZ: 'Prague,14.4,50.1|Brno,16.6,49.2|Ostrava,18.3,49.8|Karlovy Vary,12.9,50.2',
  DK: 'Copenhagen,12.6,55.7|Aarhus,10.2,56.2|Billund,9.1,55.7|Aalborg,9.9,57',
  EG: 'Cairo,31.2,30|Hurghada,33.8,27.3|Sharm El Sheikh,34.3,27.9|Luxor,32.6,25.7|Alexandria,29.9,31.2|Aswan,32.9,24.1',
  FI: 'Helsinki,24.9,60.2|Tampere,23.8,61.5|Turku,22.3,60.5|Oulu,25.5,65|Rovaniemi,25.7,66.5',
  FR: 'Paris,2.4,48.9|Nice,7.3,43.7|Lyon,4.8,45.8|Marseille,5.4,43.3|Toulouse,1.4,43.6|Bordeaux,-0.6,44.8|Nantes,-1.6,47.2|Strasbourg,7.8,48.6|Montpellier,3.9,43.6|Lille,3.1,50.6',
  DE: 'Berlin,13.4,52.5|Frankfurt,8.7,50.1|Munich,11.6,48.1|Hamburg,10,53.6|Düsseldorf,6.8,51.2|Cologne,7,50.9|Stuttgart,9.2,48.8|Hanover,9.7,52.4|Nuremberg,11.1,49.5|Leipzig,12.4,51.3|Dresden,13.7,51.1|Bremen,8.8,53.1',
  GR: 'Athens,23.7,38|Thessaloniki,22.9,40.6|Heraklion,25.1,35.3|Rhodes,28.2,36.4|Corfu,19.9,39.6|Santorini,25.4,36.4|Mykonos,25.3,37.4|Chania,24,35.5',
  HK: 'Hong Kong,114.2,22.3',
  HU: 'Budapest,19,47.5|Debrecen,21.6,47.5',
  IS: 'Reykjavik,-21.9,64.1|Akureyri,-18.1,65.7|Egilsstaðir,-14.4,65.3',
  IN: 'Delhi,77.2,28.6|New Delhi,77.2,28.6|Mumbai,72.9,19.1|Bengaluru,77.6,13|Hyderabad,78.5,17.4|Chennai,80.3,13.1|Kolkata,88.4,22.6|Pune,73.9,18.5|Ahmedabad,72.6,23|Goa,74,15.4|Kochi,76.3,9.9|Jaipur,75.8,26.9|Lucknow,80.9,26.8|Chandigarh,76.8,30.7|Thiruvananthapuram,76.9,8.5|Visakhapatnam,83.2,17.7|Indore,75.9,22.7|Nagpur,79.1,21.1|Coimbatore,77,11|Guwahati,91.7,26.1|Bhubaneswar,85.8,20.3|Patna,85.1,25.6|Varanasi,83,25.3|Srinagar,74.8,34.1|Amritsar,74.9,31.6|Udaipur,73.7,24.6|Mangaluru,74.9,12.9|Surat,72.8,21.2|Bhopal,77.4,23.3|Ranchi,85.3,23.3|Raipur,81.6,21.3|Dehradun,78,30.3|Noida,77.4,28.5|Gurugram,77,28.5',
  ID: 'Jakarta,106.8,-6.2|Bali (Denpasar),115.2,-8.7|Denpasar,115.2,-8.7|Bali,115.2,-8.7|Surabaya,112.8,-7.3|Yogyakarta,110.4,-7.8|Bandung,107.6,-6.9|Medan,98.7,3.6|Makassar,119.4,-5.1|Lombok,116.3,-8.7|Labuan Bajo,119.9,-8.5',
  IE: 'Dublin,-6.3,53.3|Cork,-8.5,51.9|Shannon,-8.9,52.7|Knock,-8.8,53.9|Kerry,-9.5,52.2',
  IL: 'Tel Aviv,34.8,32.1|Jerusalem,35.2,31.8|Eilat,34.9,29.6|Haifa,35,32.8',
  IT: 'Rome,12.5,41.9|Milan,9.2,45.5|Venice,12.3,45.4|Florence,11.3,43.8|Naples,14.3,40.9|Bologna,11.3,44.5|Turin,7.7,45.1|Pisa,10.4,43.7|Catania,15.1,37.5|Palermo,13.4,38.1|Bari,16.9,41.1|Verona,11,45.4|Cagliari,9.1,39.2|Genoa,8.9,44.4',
  JP: 'Tokyo,139.7,35.7|Osaka,135.5,34.7|Kyoto,135.8,35|Nagoya,136.9,35.2|Fukuoka,130.4,33.6|Sapporo,141.4,43.1|Okinawa (Naha),127.7,26.2|Hiroshima,132.5,34.4|Sendai,140.9,38.3|Kobe,135.2,34.7',
  KE: 'Nairobi,36.8,-1.3|Mombasa,39.7,-4|Kisumu,34.8,-0.1|Diani,39.6,-4.3',
  KR: 'Seoul,127,37.6|Busan,129.1,35.2|Jeju,126.5,33.5|Daegu,128.6,35.9|Cheongju,127.5,36.6',
  LA: 'Vientiane,102.6,18|Luang Prabang,102.1,19.9|Pakse,105.8,15.1',
  MY: 'Kuala Lumpur,101.7,3.1|Penang,100.3,5.4|Kota Kinabalu,116.1,6|Kuching,110.3,1.6|Johor Bahru,103.8,1.5|Langkawi,99.8,6.4',
  MV: 'Malé,73.5,4.2',
  MX: 'Mexico City,-99.1,19.4|Cancún,-86.9,21.2|Guadalajara,-103.3,20.7|Monterrey,-100.3,25.7|Tijuana,-117,32.5|Puerto Vallarta,-105.2,20.7|Los Cabos,-109.7,23.1|Mérida,-89.6,21|Oaxaca,-96.7,17.1',
  MA: 'Casablanca,-7.6,33.6|Marrakech,-8,31.6|Fes,-5,34|Tangier,-5.8,35.8|Agadir,-9.6,30.4|Rabat,-6.8,34',
  NP: 'Kathmandu,85.3,27.7|Pokhara,84,28.2|Lukla,86.7,27.7',
  NL: 'Amsterdam,4.9,52.4|Rotterdam,4.5,51.9|Eindhoven,5.5,51.4|Maastricht,5.7,50.9|Groningen,6.6,53.2',
  NZ: 'Auckland,174.8,-36.8|Wellington,174.8,-41.3|Christchurch,172.6,-43.5|Queenstown,168.7,-45|Dunedin,170.5,-45.9|Rotorua,176.2,-38.1',
  NO: 'Oslo,10.8,59.9|Bergen,5.3,60.4|Trondheim,10.4,63.4|Stavanger,5.7,59|Tromsø,19,69.6|Bodø,14.4,67.3',
  PE: 'Lima,-77,-12|Cusco,-72,-13.5|Arequipa,-71.5,-16.4|Iquitos,-73.2,-3.7',
  PH: 'Manila,121,14.6|Cebu,123.9,10.3|Davao,125.6,7.1|Clark,120.6,15.2|Puerto Princesa,118.7,9.7|Boracay,121.9,12|El Nido,119.4,11.2',
  PL: 'Warsaw,21,52.2|Kraków,19.9,50.1|Gdańsk,18.6,54.4|Wrocław,17,51.1|Poznań,16.9,52.4|Katowice,19,50.3',
  PT: 'Lisbon,-9.1,38.7|Porto,-8.6,41.2|Faro,-7.9,37|Funchal (Madeira),-16.9,32.7|Ponta Delgada (Azores),-25.7,37.7',
  QA: 'Doha,51.5,25.3',
  RO: 'Bucharest,26.1,44.4|Cluj-Napoca,23.6,46.8|Timișoara,21.2,45.8|Iași,27.6,47.2|Sibiu,24.2,45.8',
  SA: 'Riyadh,46.7,24.7|Jeddah,39.2,21.5|Dammam,50.1,26.4|Medina,39.6,24.5|AlUla,37.9,26.6',
  SG: 'Singapore,103.8,1.4',
  ZA: 'Johannesburg,28,-26.2|Cape Town,18.4,-33.9|Durban,31,-29.9|Pretoria,28.2,-25.7|Port Elizabeth (Gqeberha),25.6,-34',
  ES: 'Madrid,-3.7,40.4|Barcelona,2.2,41.4|Valencia,-0.4,39.5|Seville,-6,37.4|Málaga,-4.4,36.7|Palma de Mallorca,2.7,39.6|Alicante,-0.5,38.3|Bilbao,-2.9,43.3|Tenerife,-16.5,28.3|Gran Canaria,-15.4,28|Ibiza,1.4,38.9|Granada,-3.6,37.2',
  LK: 'Colombo,79.9,6.9|Hambantota,81.1,6.1|Jaffna,80,9.7',
  SE: 'Stockholm,18.1,59.3|Gothenburg,12,57.7|Malmö,13,55.6|Kiruna,20.2,67.9|Luleå,22.2,65.6',
  CH: 'Zurich,8.5,47.4|Geneva,6.1,46.2|Basel,7.6,47.6|Bern,7.4,46.9|Lugano,9,46',
  TW: 'Taipei,121.5,25|Kaohsiung,120.3,22.6|Taichung,120.7,24.1',
  TH: 'Bangkok,100.5,13.8|Phuket,98.4,7.9|Chiang Mai,99,18.8|Krabi,98.9,8.1|Koh Samui,100,9.5|Pattaya,100.9,12.9|Hat Yai,100.5,7',
  TR: 'Istanbul,29,41|Ankara,32.9,39.9|Antalya,30.7,36.9|İzmir,27.1,38.4|Bodrum,27.4,37|Dalaman,28.8,36.8|Cappadocia,34.8,38.6',
  AE: 'Dubai,55.3,25.2|Abu Dhabi,54.4,24.5|Sharjah,55.4,25.3|Ras Al Khaimah,55.9,25.8',
  GB: 'London,-0.1,51.5|Manchester,-2.2,53.5|Edinburgh,-3.2,56|Birmingham,-1.9,52.5|Glasgow,-4.3,55.9|Bristol,-2.6,51.5|Liverpool,-3,53.4|Newcastle,-1.6,55|Belfast,-5.9,54.6|Leeds,-1.5,53.8|Cardiff,-3.2,51.5|Aberdeen,-2.1,57.1',
  US: 'New York,-74,40.7|Los Angeles,-118.2,34.1|San Francisco,-122.4,37.8|Chicago,-87.6,41.9|Miami,-80.2,25.8|Washington DC,-77,38.9|Boston,-71.1,42.4|Seattle,-122.3,47.6|Atlanta,-84.4,33.7|Dallas,-96.8,32.8|Houston,-95.4,29.8|Denver,-105,39.7|Las Vegas,-115.1,36.2|Orlando,-81.4,28.5|Phoenix,-112.1,33.4|San Diego,-117.2,32.7|Philadelphia,-75.2,40|Minneapolis,-93.3,45|Detroit,-83,42.3|Austin,-97.7,30.3|Nashville,-86.8,36.2|New Orleans,-90.1,30|Portland,-122.7,45.5|Salt Lake City,-111.9,40.8|Charlotte,-80.8,35.2|Honolulu,-157.9,21.3|San Jose,-121.9,37.3|Boston Area,-71.1,42.4',
  VN: 'Hanoi,105.8,21|Ho Chi Minh City,106.7,10.8|Da Nang,108.2,16.1|Nha Trang,109.2,12.2|Phu Quoc,104,10.2|Hue,107.6,16.5',
};

const key = (name: string) => name.trim().toLowerCase();

const BY_COUNTRY = new Map<string, Map<string, MapPoint>>();
for (const [code, list] of Object.entries(CITIES)) {
  const cities = new Map<string, MapPoint>();
  for (const entry of list.split('|')) {
    const [name, lon, lat] = entry.split(',');
    cities.set(key(name), project(Number(lon), Number(lat)));
  }
  BY_COUNTRY.set(code, cities);
}

/**
 * The point for a city, or the main city of its country when the city is not listed.
 * Null when neither is known: the map then shows no pin instead of a wrong one.
 */
export function locate(name: string | null | undefined, country: string | null | undefined): MapPoint | null {
  const wanted = name ? key(name) : '';
  const cities = country ? BY_COUNTRY.get(country.toUpperCase()) : undefined;
  if (cities) return (wanted && cities.get(wanted)) || cities.values().next().value || null;
  if (!wanted) return null;
  for (const list of BY_COUNTRY.values()) {
    const hit = list.get(wanted);
    if (hit) return hit;
  }
  return null;
}
