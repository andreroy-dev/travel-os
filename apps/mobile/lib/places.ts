// Home country -> cities -> nearest airports, for the onboarding pickers.
// A curated list of the main cities and their airports (IATA). The pickers also accept a typed city
// or airport, so a place missing here never blocks anyone.

export type Place = { city: string; airports: string[] };

export const AIRPORT_NAMES: Record<string, string> = {
 "EZE": "Ezeiza",
 "AEP": "Jorge Newbery",
 "COR": "Pajas Blancas",
 "MDZ": "El Plumerillo",
 "BRC": "Teniente Candelaria",
 "SLA": "Martín Miguel de Güemes",
 "USH": "Malvinas Argentinas",
 "SYD": "Kingsford Smith",
 "MEL": "Tullamarine",
 "AVV": "Avalon",
 "BNE": "Brisbane",
 "PER": "Perth",
 "ADL": "Adelaide",
 "OOL": "Gold Coast",
 "CBR": "Canberra",
 "CNS": "Cairns",
 "HBA": "Hobart",
 "DRW": "Darwin",
 "VIE": "Vienna International",
 "SZG": "Salzburg",
 "INN": "Innsbruck",
 "GRZ": "Graz",
 "LNZ": "Linz",
 "BRU": "Brussels",
 "CRL": "Charleroi",
 "ANR": "Antwerp",
 "LGG": "Liège",
 "GRU": "Guarulhos",
 "CGH": "Congonhas",
 "VCP": "Viracopos",
 "GIG": "Galeão",
 "SDU": "Santos Dumont",
 "BSB": "Brasília",
 "SSA": "Salvador",
 "FOR": "Fortaleza",
 "REC": "Recife",
 "CNF": "Confins",
 "POA": "Salgado Filho",
 "CWB": "Afonso Pena",
 "FLN": "Florianópolis",
 "PNH": "Phnom Penh",
 "SAI": "Siem Reap-Angkor",
 "KOS": "Sihanouk",
 "YYZ": "Pearson",
 "YTZ": "Billy Bishop",
 "YVR": "Vancouver",
 "YUL": "Trudeau",
 "YYC": "Calgary",
 "YOW": "Macdonald-Cartier",
 "YEG": "Edmonton",
 "YWG": "Richardson",
 "YHZ": "Stanfield",
 "YQB": "Jean Lesage",
 "YYJ": "Victoria",
 "SCL": "Arturo Merino Benítez",
 "PUQ": "Carlos Ibáñez",
 "ANF": "Andrés Sabella",
 "PMC": "El Tepual",
 "PEK": "Capital",
 "PKX": "Daxing",
 "PVG": "Pudong",
 "SHA": "Hongqiao",
 "CAN": "Baiyun",
 "SZX": "Bao'an",
 "CTU": "Shuangliu",
 "TFU": "Tianfu",
 "HGH": "Xiaoshan",
 "XIY": "Xianyang",
 "CKG": "Jiangbei",
 "WUH": "Tianhe",
 "KMG": "Changshui",
 "BOG": "El Dorado",
 "MDE": "José María Córdova",
 "CTG": "Rafael Núñez",
 "CLO": "Alfonso Bonilla Aragón",
 "BAQ": "Ernesto Cortissoz",
 "SJO": "Juan Santamaría",
 "LIR": "Daniel Oduber Quirós",
 "LIO": "Limón",
 "ZAG": "Franjo Tuđman",
 "SPU": "Split",
 "DBV": "Dubrovnik",
 "ZAD": "Zadar",
 "PUY": "Pula",
 "RJK": "Rijeka",
 "PRG": "Václav Havel",
 "BRQ": "Brno-Tuřany",
 "OSR": "Leoš Janáček",
 "KLV": "Karlovy Vary",
 "CPH": "Kastrup",
 "AAR": "Aarhus",
 "BLL": "Billund",
 "AAL": "Aalborg",
 "CAI": "Cairo International",
 "HRG": "Hurghada",
 "SSH": "Sharm El Sheikh",
 "LXR": "Luxor",
 "HBE": "Borg El Arab",
 "ASW": "Aswan",
 "HEL": "Helsinki-Vantaa",
 "TMP": "Tampere-Pirkkala",
 "TKU": "Turku",
 "OUL": "Oulu",
 "RVN": "Rovaniemi",
 "CDG": "Charles de Gaulle",
 "ORY": "Orly",
 "BVA": "Beauvais",
 "NCE": "Côte d'Azur",
 "LYS": "Saint-Exupéry",
 "MRS": "Provence",
 "TLS": "Blagnac",
 "BOD": "Mérignac",
 "NTE": "Atlantique",
 "SXB": "Strasbourg",
 "MPL": "Méditerranée",
 "LIL": "Lesquin",
 "BER": "Brandenburg",
 "FRA": "Frankfurt",
 "MUC": "Munich",
 "HAM": "Hamburg",
 "DUS": "Düsseldorf",
 "CGN": "Cologne Bonn",
 "STR": "Stuttgart",
 "HAJ": "Hannover",
 "NUE": "Nuremberg",
 "LEJ": "Leipzig/Halle",
 "DRS": "Dresden",
 "BRE": "Bremen",
 "ATH": "Eleftherios Venizelos",
 "SKG": "Macedonia",
 "HER": "Nikos Kazantzakis",
 "RHO": "Diagoras",
 "CFU": "Ioannis Kapodistrias",
 "JTR": "Santorini",
 "JMK": "Mykonos",
 "CHQ": "Chania",
 "HKG": "Hong Kong International",
 "BUD": "Ferenc Liszt",
 "DEB": "Debrecen",
 "KEF": "Keflavík",
 "RKV": "Reykjavík Domestic",
 "AEY": "Akureyri",
 "EGS": "Egilsstaðir",
 "BOM": "Chhatrapati Shivaji Maharaj",
 "DEL": "Indira Gandhi",
 "BLR": "Kempegowda",
 "HYD": "Rajiv Gandhi",
 "MAA": "Chennai",
 "CCU": "Netaji Subhas Chandra Bose",
 "PNQ": "Pune",
 "AMD": "Sardar Vallabhbhai Patel",
 "GOI": "Dabolim",
 "GOX": "Manohar",
 "COK": "Cochin",
 "JAI": "Jaipur",
 "LKO": "Chaudhary Charan Singh",
 "IXC": "Chandigarh",
 "TRV": "Trivandrum",
 "VTZ": "Visakhapatnam",
 "IDR": "Devi Ahilya Bai Holkar",
 "NAG": "Dr. Babasaheb Ambedkar",
 "CJB": "Coimbatore",
 "GAU": "Lokpriya Gopinath Bordoloi",
 "BBI": "Biju Patnaik",
 "PAT": "Jay Prakash Narayan",
 "VNS": "Lal Bahadur Shastri",
 "SXR": "Sheikh ul-Alam",
 "ATQ": "Sri Guru Ram Dass Jee",
 "UDR": "Maharana Pratap",
 "IXE": "Mangaluru",
 "STV": "Surat",
 "BHO": "Raja Bhoj",
 "IXR": "Birsa Munda",
 "RPR": "Swami Vivekananda",
 "DED": "Jolly Grant",
 "HDO": "Noida International",
 "CGK": "Soekarno-Hatta",
 "HLP": "Halim Perdanakusuma",
 "DPS": "Ngurah Rai",
 "SUB": "Juanda",
 "YIA": "Yogyakarta International",
 "BDO": "Husein Sastranegara",
 "KNO": "Kualanamu",
 "UPG": "Sultan Hasanuddin",
 "LOP": "Lombok International",
 "LBJ": "Komodo",
 "DUB": "Dublin",
 "ORK": "Cork",
 "SNN": "Shannon",
 "NOC": "Ireland West",
 "KIR": "Kerry",
 "TLV": "Ben Gurion",
 "ETM": "Ramon",
 "HFA": "Haifa",
 "FCO": "Fiumicino",
 "CIA": "Ciampino",
 "MXP": "Malpensa",
 "LIN": "Linate",
 "BGY": "Bergamo",
 "VCE": "Marco Polo",
 "TSF": "Treviso",
 "FLR": "Peretola",
 "NAP": "Capodichino",
 "BLQ": "Marconi",
 "TRN": "Caselle",
 "PSA": "Galileo Galilei",
 "CTA": "Fontanarossa",
 "PMO": "Falcone-Borsellino",
 "BRI": "Karol Wojtyła",
 "VRN": "Villafranca",
 "CAG": "Elmas",
 "GOA": "Cristoforo Colombo",
 "HND": "Haneda",
 "NRT": "Narita",
 "KIX": "Kansai",
 "ITM": "Itami",
 "NGO": "Chubu Centrair",
 "FUK": "Fukuoka",
 "CTS": "New Chitose",
 "OKA": "Naha",
 "HIJ": "Hiroshima",
 "SDJ": "Sendai",
 "UKB": "Kobe",
 "NBO": "Jomo Kenyatta",
 "WIL": "Wilson",
 "MBA": "Moi",
 "KIS": "Kisumu",
 "UKA": "Ukunda",
 "ICN": "Incheon",
 "GMP": "Gimpo",
 "PUS": "Gimhae",
 "CJU": "Jeju",
 "TAE": "Daegu",
 "CJJ": "Cheongju",
 "VTE": "Wattay",
 "LPQ": "Luang Prabang",
 "PKZ": "Pakse",
 "KUL": "KLIA",
 "SZB": "Subang",
 "PEN": "Penang",
 "BKI": "Kota Kinabalu",
 "KCH": "Kuching",
 "JHB": "Senai",
 "LGK": "Langkawi",
 "MLE": "Velana",
 "MEX": "Benito Juárez",
 "CUN": "Cancún",
 "GDL": "Miguel Hidalgo",
 "MTY": "Mariano Escobedo",
 "TIJ": "Tijuana",
 "PVR": "Gustavo Díaz Ordaz",
 "SJD": "Los Cabos",
 "MID": "Manuel Crescencio Rejón",
 "OAX": "Xoxocotlán",
 "CMN": "Mohammed V",
 "RAK": "Menara",
 "FEZ": "Saïss",
 "TNG": "Ibn Battouta",
 "AGA": "Al Massira",
 "RBA": "Rabat-Salé",
 "KTM": "Tribhuvan",
 "PKR": "Pokhara",
 "LUA": "Tenzing-Hillary",
 "AMS": "Schiphol",
 "RTM": "Rotterdam The Hague",
 "EIN": "Eindhoven",
 "MST": "Maastricht Aachen",
 "GRQ": "Eelde",
 "AKL": "Auckland",
 "WLG": "Wellington",
 "CHC": "Christchurch",
 "ZQN": "Queenstown",
 "DUD": "Dunedin",
 "ROT": "Rotorua",
 "OSL": "Gardermoen",
 "BGO": "Flesland",
 "TRD": "Værnes",
 "SVG": "Sola",
 "TOS": "Langnes",
 "BOO": "Bodø",
 "LIM": "Jorge Chávez",
 "CUZ": "Alejandro Velasco Astete",
 "AQP": "Rodríguez Ballón",
 "IQT": "Coronel FAP Francisco Secada",
 "MNL": "Ninoy Aquino",
 "CEB": "Mactan-Cebu",
 "DVO": "Francisco Bangoy",
 "CRK": "Clark",
 "PPS": "Puerto Princesa",
 "MPH": "Caticlan",
 "ENI": "El Nido",
 "WAW": "Chopin",
 "WMI": "Modlin",
 "KRK": "John Paul II",
 "GDN": "Lech Wałęsa",
 "WRO": "Copernicus",
 "POZ": "Ławica",
 "KTW": "Pyrzowice",
 "LIS": "Humberto Delgado",
 "OPO": "Francisco Sá Carneiro",
 "FAO": "Faro",
 "FNC": "Cristiano Ronaldo",
 "PDL": "João Paulo II",
 "DOH": "Hamad",
 "OTP": "Henri Coandă",
 "CLJ": "Cluj",
 "TSR": "Traian Vuia",
 "IAS": "Iași",
 "SBZ": "Sibiu",
 "RUH": "King Khalid",
 "JED": "King Abdulaziz",
 "DMM": "King Fahd",
 "MED": "Prince Mohammad bin Abdulaziz",
 "ULH": "AlUla",
 "SIN": "Changi",
 "JNB": "O.R. Tambo",
 "CPT": "Cape Town",
 "DUR": "King Shaka",
 "PLZ": "Chief Dawid Stuurman",
 "MAD": "Barajas",
 "BCN": "El Prat",
 "VLC": "Valencia",
 "SVQ": "San Pablo",
 "AGP": "Costa del Sol",
 "PMI": "Son Sant Joan",
 "ALC": "Alicante-Elche",
 "BIO": "Bilbao",
 "TFS": "Sur",
 "TFN": "Norte",
 "LPA": "Gran Canaria",
 "IBZ": "Ibiza",
 "GRX": "Federico García Lorca",
 "CMB": "Bandaranaike",
 "HRI": "Mattala Rajapaksa",
 "JAF": "Jaffna",
 "ARN": "Arlanda",
 "BMA": "Bromma",
 "GOT": "Landvetter",
 "MMX": "Sturup",
 "KRN": "Kiruna",
 "LLA": "Kallax",
 "ZRH": "Zurich",
 "GVA": "Geneva",
 "BSL": "EuroAirport",
 "BRN": "Bern",
 "LUG": "Lugano",
 "TPE": "Taoyuan",
 "TSA": "Songshan",
 "KHH": "Kaohsiung",
 "RMQ": "Taichung",
 "BKK": "Suvarnabhumi",
 "DMK": "Don Mueang",
 "HKT": "Phuket",
 "CNX": "Chiang Mai",
 "KBV": "Krabi",
 "USM": "Samui",
 "UTP": "U-Tapao",
 "HDY": "Hat Yai",
 "IST": "Istanbul",
 "SAW": "Sabiha Gökçen",
 "ESB": "Esenboğa",
 "AYT": "Antalya",
 "ADB": "Adnan Menderes",
 "BJV": "Milas-Bodrum",
 "DLM": "Dalaman",
 "NAV": "Nevşehir Kapadokya",
 "DXB": "Dubai International",
 "DWC": "Al Maktoum",
 "AUH": "Zayed",
 "SHJ": "Sharjah",
 "RKT": "Ras Al Khaimah",
 "LHR": "Heathrow",
 "LGW": "Gatwick",
 "STN": "Stansted",
 "LTN": "Luton",
 "LCY": "City",
 "MAN": "Manchester",
 "EDI": "Edinburgh",
 "BHX": "Birmingham",
 "GLA": "Glasgow",
 "BRS": "Bristol",
 "LPL": "John Lennon",
 "NCL": "Newcastle",
 "BFS": "International",
 "BHD": "George Best City",
 "LBA": "Leeds Bradford",
 "CWL": "Cardiff",
 "ABZ": "Aberdeen",
 "JFK": "John F. Kennedy",
 "LGA": "LaGuardia",
 "EWR": "Newark Liberty",
 "LAX": "Los Angeles",
 "BUR": "Hollywood Burbank",
 "SNA": "John Wayne",
 "SFO": "San Francisco",
 "OAK": "Oakland",
 "SJC": "San Jose",
 "ORD": "O'Hare",
 "MDW": "Midway",
 "MIA": "Miami",
 "FLL": "Fort Lauderdale",
 "DCA": "Reagan National",
 "IAD": "Dulles",
 "BWI": "Baltimore/Washington",
 "BOS": "Logan",
 "SEA": "Seattle-Tacoma",
 "ATL": "Hartsfield-Jackson",
 "DFW": "Dallas/Fort Worth",
 "DAL": "Love Field",
 "IAH": "George Bush",
 "HOU": "Hobby",
 "DEN": "Denver",
 "LAS": "Harry Reid",
 "MCO": "Orlando",
 "PHX": "Sky Harbor",
 "SAN": "San Diego",
 "PHL": "Philadelphia",
 "MSP": "Minneapolis-Saint Paul",
 "DTW": "Detroit Metro",
 "AUS": "Austin-Bergstrom",
 "BNA": "Nashville",
 "MSY": "Louis Armstrong",
 "PDX": "Portland",
 "SLC": "Salt Lake City",
 "CLT": "Charlotte Douglas",
 "HNL": "Daniel K. Inouye",
 "HAN": "Nội Bài",
 "SGN": "Tân Sơn Nhất",
 "DAD": "Da Nang",
 "CXR": "Cam Ranh",
 "PQC": "Phu Quoc",
 "HUI": "Phu Bai"
};

export const PLACES: Record<string, Place[]> = {
 "AR": [
  {
   "city": "Buenos Aires",
   "airports": [
    "EZE",
    "AEP"
   ]
  },
  {
   "city": "Córdoba",
   "airports": [
    "COR"
   ]
  },
  {
   "city": "Mendoza",
   "airports": [
    "MDZ"
   ]
  },
  {
   "city": "Bariloche",
   "airports": [
    "BRC"
   ]
  },
  {
   "city": "Salta",
   "airports": [
    "SLA"
   ]
  },
  {
   "city": "Ushuaia",
   "airports": [
    "USH"
   ]
  }
 ],
 "AU": [
  {
   "city": "Sydney",
   "airports": [
    "SYD"
   ]
  },
  {
   "city": "Melbourne",
   "airports": [
    "MEL",
    "AVV"
   ]
  },
  {
   "city": "Brisbane",
   "airports": [
    "BNE"
   ]
  },
  {
   "city": "Perth",
   "airports": [
    "PER"
   ]
  },
  {
   "city": "Adelaide",
   "airports": [
    "ADL"
   ]
  },
  {
   "city": "Gold Coast",
   "airports": [
    "OOL"
   ]
  },
  {
   "city": "Canberra",
   "airports": [
    "CBR"
   ]
  },
  {
   "city": "Cairns",
   "airports": [
    "CNS"
   ]
  },
  {
   "city": "Hobart",
   "airports": [
    "HBA"
   ]
  },
  {
   "city": "Darwin",
   "airports": [
    "DRW"
   ]
  }
 ],
 "AT": [
  {
   "city": "Vienna",
   "airports": [
    "VIE"
   ]
  },
  {
   "city": "Salzburg",
   "airports": [
    "SZG"
   ]
  },
  {
   "city": "Innsbruck",
   "airports": [
    "INN"
   ]
  },
  {
   "city": "Graz",
   "airports": [
    "GRZ"
   ]
  },
  {
   "city": "Linz",
   "airports": [
    "LNZ"
   ]
  }
 ],
 "BE": [
  {
   "city": "Brussels",
   "airports": [
    "BRU",
    "CRL"
   ]
  },
  {
   "city": "Antwerp",
   "airports": [
    "ANR"
   ]
  },
  {
   "city": "Liège",
   "airports": [
    "LGG"
   ]
  },
  {
   "city": "Ghent",
   "airports": [
    "BRU"
   ]
  }
 ],
 "BR": [
  {
   "city": "São Paulo",
   "airports": [
    "GRU",
    "CGH",
    "VCP"
   ]
  },
  {
   "city": "Rio de Janeiro",
   "airports": [
    "GIG",
    "SDU"
   ]
  },
  {
   "city": "Brasília",
   "airports": [
    "BSB"
   ]
  },
  {
   "city": "Salvador",
   "airports": [
    "SSA"
   ]
  },
  {
   "city": "Fortaleza",
   "airports": [
    "FOR"
   ]
  },
  {
   "city": "Recife",
   "airports": [
    "REC"
   ]
  },
  {
   "city": "Belo Horizonte",
   "airports": [
    "CNF"
   ]
  },
  {
   "city": "Porto Alegre",
   "airports": [
    "POA"
   ]
  },
  {
   "city": "Curitiba",
   "airports": [
    "CWB"
   ]
  },
  {
   "city": "Florianópolis",
   "airports": [
    "FLN"
   ]
  }
 ],
 "KH": [
  {
   "city": "Phnom Penh",
   "airports": [
    "PNH"
   ]
  },
  {
   "city": "Siem Reap",
   "airports": [
    "SAI"
   ]
  },
  {
   "city": "Sihanoukville",
   "airports": [
    "KOS"
   ]
  }
 ],
 "CA": [
  {
   "city": "Toronto",
   "airports": [
    "YYZ",
    "YTZ"
   ]
  },
  {
   "city": "Vancouver",
   "airports": [
    "YVR"
   ]
  },
  {
   "city": "Montreal",
   "airports": [
    "YUL"
   ]
  },
  {
   "city": "Calgary",
   "airports": [
    "YYC"
   ]
  },
  {
   "city": "Ottawa",
   "airports": [
    "YOW"
   ]
  },
  {
   "city": "Edmonton",
   "airports": [
    "YEG"
   ]
  },
  {
   "city": "Winnipeg",
   "airports": [
    "YWG"
   ]
  },
  {
   "city": "Halifax",
   "airports": [
    "YHZ"
   ]
  },
  {
   "city": "Quebec City",
   "airports": [
    "YQB"
   ]
  },
  {
   "city": "Victoria",
   "airports": [
    "YYJ"
   ]
  }
 ],
 "CL": [
  {
   "city": "Santiago",
   "airports": [
    "SCL"
   ]
  },
  {
   "city": "Valparaíso",
   "airports": [
    "SCL"
   ]
  },
  {
   "city": "Punta Arenas",
   "airports": [
    "PUQ"
   ]
  },
  {
   "city": "Antofagasta",
   "airports": [
    "ANF"
   ]
  },
  {
   "city": "Puerto Montt",
   "airports": [
    "PMC"
   ]
  }
 ],
 "CN": [
  {
   "city": "Beijing",
   "airports": [
    "PEK",
    "PKX"
   ]
  },
  {
   "city": "Shanghai",
   "airports": [
    "PVG",
    "SHA"
   ]
  },
  {
   "city": "Guangzhou",
   "airports": [
    "CAN"
   ]
  },
  {
   "city": "Shenzhen",
   "airports": [
    "SZX"
   ]
  },
  {
   "city": "Chengdu",
   "airports": [
    "CTU",
    "TFU"
   ]
  },
  {
   "city": "Hangzhou",
   "airports": [
    "HGH"
   ]
  },
  {
   "city": "Xi'an",
   "airports": [
    "XIY"
   ]
  },
  {
   "city": "Chongqing",
   "airports": [
    "CKG"
   ]
  },
  {
   "city": "Wuhan",
   "airports": [
    "WUH"
   ]
  },
  {
   "city": "Kunming",
   "airports": [
    "KMG"
   ]
  }
 ],
 "CO": [
  {
   "city": "Bogotá",
   "airports": [
    "BOG"
   ]
  },
  {
   "city": "Medellín",
   "airports": [
    "MDE"
   ]
  },
  {
   "city": "Cartagena",
   "airports": [
    "CTG"
   ]
  },
  {
   "city": "Cali",
   "airports": [
    "CLO"
   ]
  },
  {
   "city": "Barranquilla",
   "airports": [
    "BAQ"
   ]
  }
 ],
 "CR": [
  {
   "city": "San José",
   "airports": [
    "SJO"
   ]
  },
  {
   "city": "Liberia",
   "airports": [
    "LIR"
   ]
  },
  {
   "city": "Limón",
   "airports": [
    "LIO"
   ]
  }
 ],
 "HR": [
  {
   "city": "Zagreb",
   "airports": [
    "ZAG"
   ]
  },
  {
   "city": "Split",
   "airports": [
    "SPU"
   ]
  },
  {
   "city": "Dubrovnik",
   "airports": [
    "DBV"
   ]
  },
  {
   "city": "Zadar",
   "airports": [
    "ZAD"
   ]
  },
  {
   "city": "Pula",
   "airports": [
    "PUY"
   ]
  },
  {
   "city": "Rijeka",
   "airports": [
    "RJK"
   ]
  }
 ],
 "CZ": [
  {
   "city": "Prague",
   "airports": [
    "PRG"
   ]
  },
  {
   "city": "Brno",
   "airports": [
    "BRQ"
   ]
  },
  {
   "city": "Ostrava",
   "airports": [
    "OSR"
   ]
  },
  {
   "city": "Karlovy Vary",
   "airports": [
    "KLV"
   ]
  }
 ],
 "DK": [
  {
   "city": "Copenhagen",
   "airports": [
    "CPH"
   ]
  },
  {
   "city": "Aarhus",
   "airports": [
    "AAR"
   ]
  },
  {
   "city": "Billund",
   "airports": [
    "BLL"
   ]
  },
  {
   "city": "Aalborg",
   "airports": [
    "AAL"
   ]
  }
 ],
 "EG": [
  {
   "city": "Cairo",
   "airports": [
    "CAI"
   ]
  },
  {
   "city": "Hurghada",
   "airports": [
    "HRG"
   ]
  },
  {
   "city": "Sharm El Sheikh",
   "airports": [
    "SSH"
   ]
  },
  {
   "city": "Luxor",
   "airports": [
    "LXR"
   ]
  },
  {
   "city": "Alexandria",
   "airports": [
    "HBE"
   ]
  },
  {
   "city": "Aswan",
   "airports": [
    "ASW"
   ]
  }
 ],
 "FI": [
  {
   "city": "Helsinki",
   "airports": [
    "HEL"
   ]
  },
  {
   "city": "Tampere",
   "airports": [
    "TMP"
   ]
  },
  {
   "city": "Turku",
   "airports": [
    "TKU"
   ]
  },
  {
   "city": "Oulu",
   "airports": [
    "OUL"
   ]
  },
  {
   "city": "Rovaniemi",
   "airports": [
    "RVN"
   ]
  }
 ],
 "FR": [
  {
   "city": "Paris",
   "airports": [
    "CDG",
    "ORY",
    "BVA"
   ]
  },
  {
   "city": "Nice",
   "airports": [
    "NCE"
   ]
  },
  {
   "city": "Lyon",
   "airports": [
    "LYS"
   ]
  },
  {
   "city": "Marseille",
   "airports": [
    "MRS"
   ]
  },
  {
   "city": "Toulouse",
   "airports": [
    "TLS"
   ]
  },
  {
   "city": "Bordeaux",
   "airports": [
    "BOD"
   ]
  },
  {
   "city": "Nantes",
   "airports": [
    "NTE"
   ]
  },
  {
   "city": "Strasbourg",
   "airports": [
    "SXB"
   ]
  },
  {
   "city": "Montpellier",
   "airports": [
    "MPL"
   ]
  },
  {
   "city": "Lille",
   "airports": [
    "LIL"
   ]
  }
 ],
 "DE": [
  {
   "city": "Berlin",
   "airports": [
    "BER"
   ]
  },
  {
   "city": "Frankfurt",
   "airports": [
    "FRA"
   ]
  },
  {
   "city": "Munich",
   "airports": [
    "MUC"
   ]
  },
  {
   "city": "Hamburg",
   "airports": [
    "HAM"
   ]
  },
  {
   "city": "Düsseldorf",
   "airports": [
    "DUS"
   ]
  },
  {
   "city": "Cologne",
   "airports": [
    "CGN"
   ]
  },
  {
   "city": "Stuttgart",
   "airports": [
    "STR"
   ]
  },
  {
   "city": "Hanover",
   "airports": [
    "HAJ"
   ]
  },
  {
   "city": "Nuremberg",
   "airports": [
    "NUE"
   ]
  },
  {
   "city": "Leipzig",
   "airports": [
    "LEJ"
   ]
  },
  {
   "city": "Dresden",
   "airports": [
    "DRS"
   ]
  },
  {
   "city": "Bremen",
   "airports": [
    "BRE"
   ]
  }
 ],
 "GR": [
  {
   "city": "Athens",
   "airports": [
    "ATH"
   ]
  },
  {
   "city": "Thessaloniki",
   "airports": [
    "SKG"
   ]
  },
  {
   "city": "Heraklion",
   "airports": [
    "HER"
   ]
  },
  {
   "city": "Rhodes",
   "airports": [
    "RHO"
   ]
  },
  {
   "city": "Corfu",
   "airports": [
    "CFU"
   ]
  },
  {
   "city": "Santorini",
   "airports": [
    "JTR"
   ]
  },
  {
   "city": "Mykonos",
   "airports": [
    "JMK"
   ]
  },
  {
   "city": "Chania",
   "airports": [
    "CHQ"
   ]
  }
 ],
 "HK": [
  {
   "city": "Hong Kong",
   "airports": [
    "HKG"
   ]
  }
 ],
 "HU": [
  {
   "city": "Budapest",
   "airports": [
    "BUD"
   ]
  },
  {
   "city": "Debrecen",
   "airports": [
    "DEB"
   ]
  }
 ],
 "IS": [
  {
   "city": "Reykjavik",
   "airports": [
    "KEF",
    "RKV"
   ]
  },
  {
   "city": "Akureyri",
   "airports": [
    "AEY"
   ]
  },
  {
   "city": "Egilsstaðir",
   "airports": [
    "EGS"
   ]
  }
 ],
 "IN": [
  {
   "city": "Mumbai",
   "airports": [
    "BOM"
   ]
  },
  {
   "city": "Delhi",
   "airports": [
    "DEL"
   ]
  },
  {
   "city": "New Delhi",
   "airports": [
    "DEL"
   ]
  },
  {
   "city": "Bengaluru",
   "airports": [
    "BLR"
   ]
  },
  {
   "city": "Hyderabad",
   "airports": [
    "HYD"
   ]
  },
  {
   "city": "Chennai",
   "airports": [
    "MAA"
   ]
  },
  {
   "city": "Kolkata",
   "airports": [
    "CCU"
   ]
  },
  {
   "city": "Pune",
   "airports": [
    "PNQ"
   ]
  },
  {
   "city": "Ahmedabad",
   "airports": [
    "AMD"
   ]
  },
  {
   "city": "Goa",
   "airports": [
    "GOI",
    "GOX"
   ]
  },
  {
   "city": "Kochi",
   "airports": [
    "COK"
   ]
  },
  {
   "city": "Jaipur",
   "airports": [
    "JAI"
   ]
  },
  {
   "city": "Lucknow",
   "airports": [
    "LKO"
   ]
  },
  {
   "city": "Chandigarh",
   "airports": [
    "IXC"
   ]
  },
  {
   "city": "Thiruvananthapuram",
   "airports": [
    "TRV"
   ]
  },
  {
   "city": "Visakhapatnam",
   "airports": [
    "VTZ"
   ]
  },
  {
   "city": "Indore",
   "airports": [
    "IDR"
   ]
  },
  {
   "city": "Nagpur",
   "airports": [
    "NAG"
   ]
  },
  {
   "city": "Coimbatore",
   "airports": [
    "CJB"
   ]
  },
  {
   "city": "Guwahati",
   "airports": [
    "GAU"
   ]
  },
  {
   "city": "Bhubaneswar",
   "airports": [
    "BBI"
   ]
  },
  {
   "city": "Patna",
   "airports": [
    "PAT"
   ]
  },
  {
   "city": "Varanasi",
   "airports": [
    "VNS"
   ]
  },
  {
   "city": "Srinagar",
   "airports": [
    "SXR"
   ]
  },
  {
   "city": "Amritsar",
   "airports": [
    "ATQ"
   ]
  },
  {
   "city": "Udaipur",
   "airports": [
    "UDR"
   ]
  },
  {
   "city": "Mangaluru",
   "airports": [
    "IXE"
   ]
  },
  {
   "city": "Surat",
   "airports": [
    "STV"
   ]
  },
  {
   "city": "Bhopal",
   "airports": [
    "BHO"
   ]
  },
  {
   "city": "Ranchi",
   "airports": [
    "IXR"
   ]
  },
  {
   "city": "Raipur",
   "airports": [
    "RPR"
   ]
  },
  {
   "city": "Dehradun",
   "airports": [
    "DED"
   ]
  },
  {
   "city": "Noida",
   "airports": [
    "DEL",
    "HDO"
   ]
  },
  {
   "city": "Gurugram",
   "airports": [
    "DEL"
   ]
  }
 ],
 "ID": [
  {
   "city": "Jakarta",
   "airports": [
    "CGK",
    "HLP"
   ]
  },
  {
   "city": "Bali (Denpasar)",
   "airports": [
    "DPS"
   ]
  },
  {
   "city": "Surabaya",
   "airports": [
    "SUB"
   ]
  },
  {
   "city": "Yogyakarta",
   "airports": [
    "YIA"
   ]
  },
  {
   "city": "Bandung",
   "airports": [
    "BDO"
   ]
  },
  {
   "city": "Medan",
   "airports": [
    "KNO"
   ]
  },
  {
   "city": "Makassar",
   "airports": [
    "UPG"
   ]
  },
  {
   "city": "Lombok",
   "airports": [
    "LOP"
   ]
  },
  {
   "city": "Labuan Bajo",
   "airports": [
    "LBJ"
   ]
  }
 ],
 "IE": [
  {
   "city": "Dublin",
   "airports": [
    "DUB"
   ]
  },
  {
   "city": "Cork",
   "airports": [
    "ORK"
   ]
  },
  {
   "city": "Shannon",
   "airports": [
    "SNN"
   ]
  },
  {
   "city": "Knock",
   "airports": [
    "NOC"
   ]
  },
  {
   "city": "Kerry",
   "airports": [
    "KIR"
   ]
  }
 ],
 "IL": [
  {
   "city": "Tel Aviv",
   "airports": [
    "TLV"
   ]
  },
  {
   "city": "Jerusalem",
   "airports": [
    "TLV"
   ]
  },
  {
   "city": "Eilat",
   "airports": [
    "ETM"
   ]
  },
  {
   "city": "Haifa",
   "airports": [
    "HFA"
   ]
  }
 ],
 "IT": [
  {
   "city": "Rome",
   "airports": [
    "FCO",
    "CIA"
   ]
  },
  {
   "city": "Milan",
   "airports": [
    "MXP",
    "LIN",
    "BGY"
   ]
  },
  {
   "city": "Venice",
   "airports": [
    "VCE",
    "TSF"
   ]
  },
  {
   "city": "Florence",
   "airports": [
    "FLR"
   ]
  },
  {
   "city": "Naples",
   "airports": [
    "NAP"
   ]
  },
  {
   "city": "Bologna",
   "airports": [
    "BLQ"
   ]
  },
  {
   "city": "Turin",
   "airports": [
    "TRN"
   ]
  },
  {
   "city": "Pisa",
   "airports": [
    "PSA"
   ]
  },
  {
   "city": "Catania",
   "airports": [
    "CTA"
   ]
  },
  {
   "city": "Palermo",
   "airports": [
    "PMO"
   ]
  },
  {
   "city": "Bari",
   "airports": [
    "BRI"
   ]
  },
  {
   "city": "Verona",
   "airports": [
    "VRN"
   ]
  },
  {
   "city": "Cagliari",
   "airports": [
    "CAG"
   ]
  },
  {
   "city": "Genoa",
   "airports": [
    "GOA"
   ]
  }
 ],
 "JP": [
  {
   "city": "Tokyo",
   "airports": [
    "HND",
    "NRT"
   ]
  },
  {
   "city": "Osaka",
   "airports": [
    "KIX",
    "ITM"
   ]
  },
  {
   "city": "Kyoto",
   "airports": [
    "KIX",
    "ITM"
   ]
  },
  {
   "city": "Nagoya",
   "airports": [
    "NGO"
   ]
  },
  {
   "city": "Fukuoka",
   "airports": [
    "FUK"
   ]
  },
  {
   "city": "Sapporo",
   "airports": [
    "CTS"
   ]
  },
  {
   "city": "Okinawa (Naha)",
   "airports": [
    "OKA"
   ]
  },
  {
   "city": "Hiroshima",
   "airports": [
    "HIJ"
   ]
  },
  {
   "city": "Sendai",
   "airports": [
    "SDJ"
   ]
  },
  {
   "city": "Kobe",
   "airports": [
    "UKB",
    "KIX"
   ]
  }
 ],
 "KE": [
  {
   "city": "Nairobi",
   "airports": [
    "NBO",
    "WIL"
   ]
  },
  {
   "city": "Mombasa",
   "airports": [
    "MBA"
   ]
  },
  {
   "city": "Kisumu",
   "airports": [
    "KIS"
   ]
  },
  {
   "city": "Diani",
   "airports": [
    "UKA"
   ]
  }
 ],
 "KR": [
  {
   "city": "Seoul",
   "airports": [
    "ICN",
    "GMP"
   ]
  },
  {
   "city": "Busan",
   "airports": [
    "PUS"
   ]
  },
  {
   "city": "Jeju",
   "airports": [
    "CJU"
   ]
  },
  {
   "city": "Daegu",
   "airports": [
    "TAE"
   ]
  },
  {
   "city": "Cheongju",
   "airports": [
    "CJJ"
   ]
  }
 ],
 "LA": [
  {
   "city": "Vientiane",
   "airports": [
    "VTE"
   ]
  },
  {
   "city": "Luang Prabang",
   "airports": [
    "LPQ"
   ]
  },
  {
   "city": "Pakse",
   "airports": [
    "PKZ"
   ]
  }
 ],
 "MY": [
  {
   "city": "Kuala Lumpur",
   "airports": [
    "KUL",
    "SZB"
   ]
  },
  {
   "city": "Penang",
   "airports": [
    "PEN"
   ]
  },
  {
   "city": "Kota Kinabalu",
   "airports": [
    "BKI"
   ]
  },
  {
   "city": "Kuching",
   "airports": [
    "KCH"
   ]
  },
  {
   "city": "Johor Bahru",
   "airports": [
    "JHB"
   ]
  },
  {
   "city": "Langkawi",
   "airports": [
    "LGK"
   ]
  }
 ],
 "MV": [
  {
   "city": "Malé",
   "airports": [
    "MLE"
   ]
  }
 ],
 "MX": [
  {
   "city": "Mexico City",
   "airports": [
    "MEX"
   ]
  },
  {
   "city": "Cancún",
   "airports": [
    "CUN"
   ]
  },
  {
   "city": "Guadalajara",
   "airports": [
    "GDL"
   ]
  },
  {
   "city": "Monterrey",
   "airports": [
    "MTY"
   ]
  },
  {
   "city": "Tijuana",
   "airports": [
    "TIJ"
   ]
  },
  {
   "city": "Puerto Vallarta",
   "airports": [
    "PVR"
   ]
  },
  {
   "city": "Los Cabos",
   "airports": [
    "SJD"
   ]
  },
  {
   "city": "Mérida",
   "airports": [
    "MID"
   ]
  },
  {
   "city": "Oaxaca",
   "airports": [
    "OAX"
   ]
  }
 ],
 "MA": [
  {
   "city": "Casablanca",
   "airports": [
    "CMN"
   ]
  },
  {
   "city": "Marrakech",
   "airports": [
    "RAK"
   ]
  },
  {
   "city": "Fes",
   "airports": [
    "FEZ"
   ]
  },
  {
   "city": "Tangier",
   "airports": [
    "TNG"
   ]
  },
  {
   "city": "Agadir",
   "airports": [
    "AGA"
   ]
  },
  {
   "city": "Rabat",
   "airports": [
    "RBA"
   ]
  }
 ],
 "NP": [
  {
   "city": "Kathmandu",
   "airports": [
    "KTM"
   ]
  },
  {
   "city": "Pokhara",
   "airports": [
    "PKR"
   ]
  },
  {
   "city": "Lukla",
   "airports": [
    "LUA"
   ]
  }
 ],
 "NL": [
  {
   "city": "Amsterdam",
   "airports": [
    "AMS"
   ]
  },
  {
   "city": "Rotterdam",
   "airports": [
    "RTM"
   ]
  },
  {
   "city": "Eindhoven",
   "airports": [
    "EIN"
   ]
  },
  {
   "city": "Maastricht",
   "airports": [
    "MST"
   ]
  },
  {
   "city": "Groningen",
   "airports": [
    "GRQ"
   ]
  }
 ],
 "NZ": [
  {
   "city": "Auckland",
   "airports": [
    "AKL"
   ]
  },
  {
   "city": "Wellington",
   "airports": [
    "WLG"
   ]
  },
  {
   "city": "Christchurch",
   "airports": [
    "CHC"
   ]
  },
  {
   "city": "Queenstown",
   "airports": [
    "ZQN"
   ]
  },
  {
   "city": "Dunedin",
   "airports": [
    "DUD"
   ]
  },
  {
   "city": "Rotorua",
   "airports": [
    "ROT"
   ]
  }
 ],
 "NO": [
  {
   "city": "Oslo",
   "airports": [
    "OSL"
   ]
  },
  {
   "city": "Bergen",
   "airports": [
    "BGO"
   ]
  },
  {
   "city": "Trondheim",
   "airports": [
    "TRD"
   ]
  },
  {
   "city": "Stavanger",
   "airports": [
    "SVG"
   ]
  },
  {
   "city": "Tromsø",
   "airports": [
    "TOS"
   ]
  },
  {
   "city": "Bodø",
   "airports": [
    "BOO"
   ]
  }
 ],
 "PE": [
  {
   "city": "Lima",
   "airports": [
    "LIM"
   ]
  },
  {
   "city": "Cusco",
   "airports": [
    "CUZ"
   ]
  },
  {
   "city": "Arequipa",
   "airports": [
    "AQP"
   ]
  },
  {
   "city": "Iquitos",
   "airports": [
    "IQT"
   ]
  }
 ],
 "PH": [
  {
   "city": "Manila",
   "airports": [
    "MNL"
   ]
  },
  {
   "city": "Cebu",
   "airports": [
    "CEB"
   ]
  },
  {
   "city": "Davao",
   "airports": [
    "DVO"
   ]
  },
  {
   "city": "Clark",
   "airports": [
    "CRK"
   ]
  },
  {
   "city": "Puerto Princesa",
   "airports": [
    "PPS"
   ]
  },
  {
   "city": "Boracay",
   "airports": [
    "MPH"
   ]
  },
  {
   "city": "El Nido",
   "airports": [
    "ENI"
   ]
  }
 ],
 "PL": [
  {
   "city": "Warsaw",
   "airports": [
    "WAW",
    "WMI"
   ]
  },
  {
   "city": "Kraków",
   "airports": [
    "KRK"
   ]
  },
  {
   "city": "Gdańsk",
   "airports": [
    "GDN"
   ]
  },
  {
   "city": "Wrocław",
   "airports": [
    "WRO"
   ]
  },
  {
   "city": "Poznań",
   "airports": [
    "POZ"
   ]
  },
  {
   "city": "Katowice",
   "airports": [
    "KTW"
   ]
  }
 ],
 "PT": [
  {
   "city": "Lisbon",
   "airports": [
    "LIS"
   ]
  },
  {
   "city": "Porto",
   "airports": [
    "OPO"
   ]
  },
  {
   "city": "Faro",
   "airports": [
    "FAO"
   ]
  },
  {
   "city": "Funchal (Madeira)",
   "airports": [
    "FNC"
   ]
  },
  {
   "city": "Ponta Delgada (Azores)",
   "airports": [
    "PDL"
   ]
  }
 ],
 "QA": [
  {
   "city": "Doha",
   "airports": [
    "DOH"
   ]
  }
 ],
 "RO": [
  {
   "city": "Bucharest",
   "airports": [
    "OTP"
   ]
  },
  {
   "city": "Cluj-Napoca",
   "airports": [
    "CLJ"
   ]
  },
  {
   "city": "Timișoara",
   "airports": [
    "TSR"
   ]
  },
  {
   "city": "Iași",
   "airports": [
    "IAS"
   ]
  },
  {
   "city": "Sibiu",
   "airports": [
    "SBZ"
   ]
  }
 ],
 "SA": [
  {
   "city": "Riyadh",
   "airports": [
    "RUH"
   ]
  },
  {
   "city": "Jeddah",
   "airports": [
    "JED"
   ]
  },
  {
   "city": "Dammam",
   "airports": [
    "DMM"
   ]
  },
  {
   "city": "Medina",
   "airports": [
    "MED"
   ]
  },
  {
   "city": "AlUla",
   "airports": [
    "ULH"
   ]
  }
 ],
 "SG": [
  {
   "city": "Singapore",
   "airports": [
    "SIN"
   ]
  }
 ],
 "ZA": [
  {
   "city": "Johannesburg",
   "airports": [
    "JNB"
   ]
  },
  {
   "city": "Cape Town",
   "airports": [
    "CPT"
   ]
  },
  {
   "city": "Durban",
   "airports": [
    "DUR"
   ]
  },
  {
   "city": "Pretoria",
   "airports": [
    "JNB"
   ]
  },
  {
   "city": "Port Elizabeth (Gqeberha)",
   "airports": [
    "PLZ"
   ]
  }
 ],
 "ES": [
  {
   "city": "Madrid",
   "airports": [
    "MAD"
   ]
  },
  {
   "city": "Barcelona",
   "airports": [
    "BCN"
   ]
  },
  {
   "city": "Valencia",
   "airports": [
    "VLC"
   ]
  },
  {
   "city": "Seville",
   "airports": [
    "SVQ"
   ]
  },
  {
   "city": "Málaga",
   "airports": [
    "AGP"
   ]
  },
  {
   "city": "Palma de Mallorca",
   "airports": [
    "PMI"
   ]
  },
  {
   "city": "Alicante",
   "airports": [
    "ALC"
   ]
  },
  {
   "city": "Bilbao",
   "airports": [
    "BIO"
   ]
  },
  {
   "city": "Tenerife",
   "airports": [
    "TFS",
    "TFN"
   ]
  },
  {
   "city": "Gran Canaria",
   "airports": [
    "LPA"
   ]
  },
  {
   "city": "Ibiza",
   "airports": [
    "IBZ"
   ]
  },
  {
   "city": "Granada",
   "airports": [
    "GRX"
   ]
  }
 ],
 "LK": [
  {
   "city": "Colombo",
   "airports": [
    "CMB"
   ]
  },
  {
   "city": "Hambantota",
   "airports": [
    "HRI"
   ]
  },
  {
   "city": "Jaffna",
   "airports": [
    "JAF"
   ]
  }
 ],
 "SE": [
  {
   "city": "Stockholm",
   "airports": [
    "ARN",
    "BMA"
   ]
  },
  {
   "city": "Gothenburg",
   "airports": [
    "GOT"
   ]
  },
  {
   "city": "Malmö",
   "airports": [
    "MMX"
   ]
  },
  {
   "city": "Kiruna",
   "airports": [
    "KRN"
   ]
  },
  {
   "city": "Luleå",
   "airports": [
    "LLA"
   ]
  }
 ],
 "CH": [
  {
   "city": "Zurich",
   "airports": [
    "ZRH"
   ]
  },
  {
   "city": "Geneva",
   "airports": [
    "GVA"
   ]
  },
  {
   "city": "Basel",
   "airports": [
    "BSL"
   ]
  },
  {
   "city": "Bern",
   "airports": [
    "BRN"
   ]
  },
  {
   "city": "Lugano",
   "airports": [
    "LUG"
   ]
  }
 ],
 "TW": [
  {
   "city": "Taipei",
   "airports": [
    "TPE",
    "TSA"
   ]
  },
  {
   "city": "Kaohsiung",
   "airports": [
    "KHH"
   ]
  },
  {
   "city": "Taichung",
   "airports": [
    "RMQ"
   ]
  }
 ],
 "TH": [
  {
   "city": "Bangkok",
   "airports": [
    "BKK",
    "DMK"
   ]
  },
  {
   "city": "Phuket",
   "airports": [
    "HKT"
   ]
  },
  {
   "city": "Chiang Mai",
   "airports": [
    "CNX"
   ]
  },
  {
   "city": "Krabi",
   "airports": [
    "KBV"
   ]
  },
  {
   "city": "Koh Samui",
   "airports": [
    "USM"
   ]
  },
  {
   "city": "Pattaya",
   "airports": [
    "UTP"
   ]
  },
  {
   "city": "Hat Yai",
   "airports": [
    "HDY"
   ]
  }
 ],
 "TR": [
  {
   "city": "Istanbul",
   "airports": [
    "IST",
    "SAW"
   ]
  },
  {
   "city": "Ankara",
   "airports": [
    "ESB"
   ]
  },
  {
   "city": "Antalya",
   "airports": [
    "AYT"
   ]
  },
  {
   "city": "İzmir",
   "airports": [
    "ADB"
   ]
  },
  {
   "city": "Bodrum",
   "airports": [
    "BJV"
   ]
  },
  {
   "city": "Dalaman",
   "airports": [
    "DLM"
   ]
  },
  {
   "city": "Cappadocia",
   "airports": [
    "NAV"
   ]
  }
 ],
 "AE": [
  {
   "city": "Dubai",
   "airports": [
    "DXB",
    "DWC"
   ]
  },
  {
   "city": "Abu Dhabi",
   "airports": [
    "AUH"
   ]
  },
  {
   "city": "Sharjah",
   "airports": [
    "SHJ"
   ]
  },
  {
   "city": "Ras Al Khaimah",
   "airports": [
    "RKT"
   ]
  }
 ],
 "GB": [
  {
   "city": "London",
   "airports": [
    "LHR",
    "LGW",
    "STN",
    "LTN",
    "LCY"
   ]
  },
  {
   "city": "Manchester",
   "airports": [
    "MAN"
   ]
  },
  {
   "city": "Edinburgh",
   "airports": [
    "EDI"
   ]
  },
  {
   "city": "Birmingham",
   "airports": [
    "BHX"
   ]
  },
  {
   "city": "Glasgow",
   "airports": [
    "GLA"
   ]
  },
  {
   "city": "Bristol",
   "airports": [
    "BRS"
   ]
  },
  {
   "city": "Liverpool",
   "airports": [
    "LPL"
   ]
  },
  {
   "city": "Newcastle",
   "airports": [
    "NCL"
   ]
  },
  {
   "city": "Belfast",
   "airports": [
    "BFS",
    "BHD"
   ]
  },
  {
   "city": "Leeds",
   "airports": [
    "LBA"
   ]
  },
  {
   "city": "Cardiff",
   "airports": [
    "CWL"
   ]
  },
  {
   "city": "Aberdeen",
   "airports": [
    "ABZ"
   ]
  }
 ],
 "US": [
  {
   "city": "New York",
   "airports": [
    "JFK",
    "LGA",
    "EWR"
   ]
  },
  {
   "city": "Los Angeles",
   "airports": [
    "LAX",
    "BUR",
    "SNA"
   ]
  },
  {
   "city": "San Francisco",
   "airports": [
    "SFO",
    "OAK",
    "SJC"
   ]
  },
  {
   "city": "Chicago",
   "airports": [
    "ORD",
    "MDW"
   ]
  },
  {
   "city": "Miami",
   "airports": [
    "MIA",
    "FLL"
   ]
  },
  {
   "city": "Washington DC",
   "airports": [
    "DCA",
    "IAD",
    "BWI"
   ]
  },
  {
   "city": "Boston",
   "airports": [
    "BOS"
   ]
  },
  {
   "city": "Seattle",
   "airports": [
    "SEA"
   ]
  },
  {
   "city": "Atlanta",
   "airports": [
    "ATL"
   ]
  },
  {
   "city": "Dallas",
   "airports": [
    "DFW",
    "DAL"
   ]
  },
  {
   "city": "Houston",
   "airports": [
    "IAH",
    "HOU"
   ]
  },
  {
   "city": "Denver",
   "airports": [
    "DEN"
   ]
  },
  {
   "city": "Las Vegas",
   "airports": [
    "LAS"
   ]
  },
  {
   "city": "Orlando",
   "airports": [
    "MCO"
   ]
  },
  {
   "city": "Phoenix",
   "airports": [
    "PHX"
   ]
  },
  {
   "city": "San Diego",
   "airports": [
    "SAN"
   ]
  },
  {
   "city": "Philadelphia",
   "airports": [
    "PHL"
   ]
  },
  {
   "city": "Minneapolis",
   "airports": [
    "MSP"
   ]
  },
  {
   "city": "Detroit",
   "airports": [
    "DTW"
   ]
  },
  {
   "city": "Austin",
   "airports": [
    "AUS"
   ]
  },
  {
   "city": "Nashville",
   "airports": [
    "BNA"
   ]
  },
  {
   "city": "New Orleans",
   "airports": [
    "MSY"
   ]
  },
  {
   "city": "Portland",
   "airports": [
    "PDX"
   ]
  },
  {
   "city": "Salt Lake City",
   "airports": [
    "SLC"
   ]
  },
  {
   "city": "Charlotte",
   "airports": [
    "CLT"
   ]
  },
  {
   "city": "Honolulu",
   "airports": [
    "HNL"
   ]
  },
  {
   "city": "San Jose",
   "airports": [
    "SJC",
    "SFO"
   ]
  },
  {
   "city": "Boston Area",
   "airports": [
    "BOS"
   ]
  }
 ],
 "VN": [
  {
   "city": "Hanoi",
   "airports": [
    "HAN"
   ]
  },
  {
   "city": "Ho Chi Minh City",
   "airports": [
    "SGN"
   ]
  },
  {
   "city": "Da Nang",
   "airports": [
    "DAD"
   ]
  },
  {
   "city": "Nha Trang",
   "airports": [
    "CXR"
   ]
  },
  {
   "city": "Phu Quoc",
   "airports": [
    "PQC"
   ]
  },
  {
   "city": "Hue",
   "airports": [
    "HUI"
   ]
  }
 ]
};

/** The usual currency of a country, where the app supports it. */
export const COUNTRY_CURRENCY: Record<string, string> = {
 "AU": "AUD",
 "AT": "EUR",
 "BE": "EUR",
 "BR": "BRL",
 "KH": "USD",
 "CA": "CAD",
 "CN": "CNY",
 "HR": "EUR",
 "CZ": "CZK",
 "DK": "DKK",
 "FI": "EUR",
 "FR": "EUR",
 "DE": "EUR",
 "GR": "EUR",
 "HK": "HKD",
 "HU": "HUF",
 "IN": "INR",
 "ID": "IDR",
 "IE": "EUR",
 "IT": "EUR",
 "JP": "JPY",
 "KR": "KRW",
 "MY": "MYR",
 "MX": "MXN",
 "MA": "MAD",
 "NL": "EUR",
 "NZ": "NZD",
 "NO": "NOK",
 "PH": "PHP",
 "PL": "PLN",
 "PT": "EUR",
 "SA": "SAR",
 "SG": "SGD",
 "ZA": "ZAR",
 "ES": "EUR",
 "SE": "SEK",
 "CH": "CHF",
 "TH": "THB",
 "TR": "TRY",
 "AE": "AED",
 "GB": "GBP",
 "US": "USD",
 "VN": "VND"
};

export function citiesOf(country: string | null | undefined): Place[] {
  return (country && PLACES[country.toUpperCase()]) || [];
}

export function airportsOf(country: string | null | undefined, city: string | null | undefined): string[] {
  const place = citiesOf(country).find((item) => item.city.toLowerCase() === (city ?? '').toLowerCase());
  return place?.airports ?? [];
}

export function airportsInCountry(country: string | null | undefined): string[] {
  return [...new Set(citiesOf(country).flatMap((item) => item.airports))].sort();
}

export function airportLabel(code: string): string {
  return AIRPORT_NAMES[code] ? `${code} · ${AIRPORT_NAMES[code]}` : code;
}

/** The curated city with this name, and its country, if there is one. */
export function findCity(name: string | null | undefined): { city: string; country: string } | null {
  const want = (name ?? '').trim().toLowerCase();
  if (!want) return null;
  for (const [country, places] of Object.entries(PLACES)) {
    const hit = places.find((p) => p.city.toLowerCase() === want);
    if (hit) return { city: hit.city, country };
  }
  return null;
}
