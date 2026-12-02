import type { Params } from "../lib/model";

export interface Country {
  code: string;
  name: string;
  currency: string;
}

const RAW: [string, string, string][] = [
  ["AF", "Afghanistan", "AFN"],
  ["AL", "Albania", "ALL"],
  ["DZ", "Algeria", "DZD"],
  ["AD", "Andorra", "EUR"],
  ["AO", "Angola", "AOA"],
  ["AG", "Antigua and Barbuda", "XCD"],
  ["AR", "Argentina", "ARS"],
  ["AM", "Armenia", "AMD"],
  ["AU", "Australia", "AUD"],
  ["AT", "Austria", "EUR"],
  ["AZ", "Azerbaijan", "AZN"],
  ["BS", "Bahamas", "BSD"],
  ["BH", "Bahrain", "BHD"],
  ["BD", "Bangladesh", "BDT"],
  ["BB", "Barbados", "BBD"],
  ["BY", "Belarus", "BYN"],
  ["BE", "Belgium", "EUR"],
  ["BZ", "Belize", "BZD"],
  ["BJ", "Benin", "XOF"],
  ["BT", "Bhutan", "BTN"],
  ["BO", "Bolivia", "BOB"],
  ["BA", "Bosnia and Herzegovina", "BAM"],
  ["BW", "Botswana", "BWP"],
  ["BR", "Brazil", "BRL"],
  ["BN", "Brunei", "BND"],
  ["BG", "Bulgaria", "EUR"],
  ["BF", "Burkina Faso", "XOF"],
  ["BI", "Burundi", "BIF"],
  ["KH", "Cambodia", "KHR"],
  ["CM", "Cameroon", "XAF"],
  ["CA", "Canada", "CAD"],
  ["CV", "Cabo Verde", "CVE"],
  ["CF", "Central African Republic", "XAF"],
  ["TD", "Chad", "XAF"],
  ["CL", "Chile", "CLP"],
  ["CN", "China", "CNY"],
  ["CO", "Colombia", "COP"],
  ["KM", "Comoros", "KMF"],
  ["CG", "Congo", "XAF"],
  ["CD", "Congo (DR)", "CDF"],
  ["CR", "Costa Rica", "CRC"],
  ["CI", "Côte d'Ivoire", "XOF"],
  ["HR", "Croatia", "EUR"],
  ["CU", "Cuba", "CUP"],
  ["CY", "Cyprus", "EUR"],
  ["CZ", "Czechia", "CZK"],
  ["DK", "Denmark", "DKK"],
  ["DJ", "Djibouti", "DJF"],
  ["DM", "Dominica", "XCD"],
  ["DO", "Dominican Republic", "DOP"],
  ["EC", "Ecuador", "USD"],
  ["EG", "Egypt", "EGP"],
  ["SV", "El Salvador", "USD"],
  ["GQ", "Equatorial Guinea", "XAF"],
  ["ER", "Eritrea", "ERN"],
  ["EE", "Estonia", "EUR"],
  ["SZ", "Eswatini", "SZL"],
  ["ET", "Ethiopia", "ETB"],
  ["FJ", "Fiji", "FJD"],
  ["FI", "Finland", "EUR"],
  ["FR", "France", "EUR"],
  ["GA", "Gabon", "XAF"],
  ["GM", "Gambia", "GMD"],
  ["GE", "Georgia", "GEL"],
  ["DE", "Germany", "EUR"],
  ["GH", "Ghana", "GHS"],
  ["GR", "Greece", "EUR"],
  ["GD", "Grenada", "XCD"],
  ["GT", "Guatemala", "GTQ"],
  ["GN", "Guinea", "GNF"],
  ["GW", "Guinea-Bissau", "XOF"],
  ["GY", "Guyana", "GYD"],
  ["HT", "Haiti", "HTG"],
  ["HN", "Honduras", "HNL"],
  ["HK", "Hong Kong", "HKD"],
  ["HU", "Hungary", "HUF"],
  ["IS", "Iceland", "ISK"],
  ["IN", "India", "INR"],
  ["ID", "Indonesia", "IDR"],
  ["IR", "Iran", "IRR"],
  ["IQ", "Iraq", "IQD"],
  ["IE", "Ireland", "EUR"],
  ["IL", "Israel", "ILS"],
  ["IT", "Italy", "EUR"],
  ["JM", "Jamaica", "JMD"],
  ["JP", "Japan", "JPY"],
  ["JO", "Jordan", "JOD"],
  ["KZ", "Kazakhstan", "KZT"],
  ["KE", "Kenya", "KES"],
  ["KI", "Kiribati", "AUD"],
  ["XK", "Kosovo", "EUR"],
  ["KW", "Kuwait", "KWD"],
  ["KG", "Kyrgyzstan", "KGS"],
  ["LA", "Laos", "LAK"],
  ["LV", "Latvia", "EUR"],
  ["LB", "Lebanon", "LBP"],
  ["LS", "Lesotho", "LSL"],
  ["LR", "Liberia", "LRD"],
  ["LY", "Libya", "LYD"],
  ["LI", "Liechtenstein", "CHF"],
  ["LT", "Lithuania", "EUR"],
  ["LU", "Luxembourg", "EUR"],
  ["MO", "Macao", "MOP"],
  ["MG", "Madagascar", "MGA"],
  ["MW", "Malawi", "MWK"],
  ["MY", "Malaysia", "MYR"],
  ["MV", "Maldives", "MVR"],
  ["ML", "Mali", "XOF"],
  ["MT", "Malta", "EUR"],
  ["MH", "Marshall Islands", "USD"],
  ["MR", "Mauritania", "MRU"],
  ["MU", "Mauritius", "MUR"],
  ["MX", "Mexico", "MXN"],
  ["FM", "Micronesia", "USD"],
  ["MD", "Moldova", "MDL"],
  ["MC", "Monaco", "EUR"],
  ["MN", "Mongolia", "MNT"],
  ["ME", "Montenegro", "EUR"],
  ["MA", "Morocco", "MAD"],
  ["MZ", "Mozambique", "MZN"],
  ["MM", "Myanmar", "MMK"],
  ["NA", "Namibia", "NAD"],
  ["NR", "Nauru", "AUD"],
  ["NP", "Nepal", "NPR"],
  ["NL", "Netherlands", "EUR"],
  ["NZ", "New Zealand", "NZD"],
  ["NI", "Nicaragua", "NIO"],
  ["NE", "Niger", "XOF"],
  ["NG", "Nigeria", "NGN"],
  ["MK", "North Macedonia", "MKD"],
  ["NO", "Norway", "NOK"],
  ["OM", "Oman", "OMR"],
  ["PK", "Pakistan", "PKR"],
  ["PW", "Palau", "USD"],
  ["PS", "Palestine", "ILS"],
  ["PA", "Panama", "USD"],
  ["PG", "Papua New Guinea", "PGK"],
  ["PY", "Paraguay", "PYG"],
  ["PE", "Peru", "PEN"],
  ["PH", "Philippines", "PHP"],
  ["PL", "Poland", "PLN"],
  ["PT", "Portugal", "EUR"],
  ["PR", "Puerto Rico", "USD"],
  ["QA", "Qatar", "QAR"],
  ["RO", "Romania", "RON"],
  ["RU", "Russia", "RUB"],
  ["RW", "Rwanda", "RWF"],
  ["KN", "Saint Kitts and Nevis", "XCD"],
  ["LC", "Saint Lucia", "XCD"],
  ["VC", "Saint Vincent and the Grenadines", "XCD"],
  ["WS", "Samoa", "WST"],
  ["SM", "San Marino", "EUR"],
  ["ST", "São Tomé and Príncipe", "STN"],
  ["SA", "Saudi Arabia", "SAR"],
  ["SN", "Senegal", "XOF"],
  ["RS", "Serbia", "RSD"],
  ["SC", "Seychelles", "SCR"],
  ["SL", "Sierra Leone", "SLE"],
  ["SG", "Singapore", "SGD"],
  ["SK", "Slovakia", "EUR"],
  ["SI", "Slovenia", "EUR"],
  ["SB", "Solomon Islands", "SBD"],
  ["SO", "Somalia", "SOS"],
  ["ZA", "South Africa", "ZAR"],
  ["KR", "South Korea", "KRW"],
  ["SS", "South Sudan", "SSP"],
  ["ES", "Spain", "EUR"],
  ["LK", "Sri Lanka", "LKR"],
  ["SD", "Sudan", "SDG"],
  ["SR", "Suriname", "SRD"],
  ["SE", "Sweden", "SEK"],
  ["CH", "Switzerland", "CHF"],
  ["SY", "Syria", "SYP"],
  ["TW", "Taiwan", "TWD"],
  ["TJ", "Tajikistan", "TJS"],
  ["TZ", "Tanzania", "TZS"],
  ["TH", "Thailand", "THB"],
  ["TL", "Timor-Leste", "USD"],
  ["TG", "Togo", "XOF"],
  ["TO", "Tonga", "TOP"],
  ["TT", "Trinidad and Tobago", "TTD"],
  ["TN", "Tunisia", "TND"],
  ["TR", "Türkiye", "TRY"],
  ["TM", "Turkmenistan", "TMT"],
  ["TV", "Tuvalu", "AUD"],
  ["UG", "Uganda", "UGX"],
  ["UA", "Ukraine", "UAH"],
  ["AE", "United Arab Emirates", "AED"],
  ["GB", "United Kingdom", "GBP"],
  ["US", "United States", "USD"],
  ["UY", "Uruguay", "UYU"],
  ["UZ", "Uzbekistan", "UZS"],
  ["VU", "Vanuatu", "VUV"],
  ["VA", "Vatican City", "EUR"],
  ["VE", "Venezuela", "VES"],
  ["VN", "Vietnam", "VND"],
  ["YE", "Yemen", "YER"],
  ["ZM", "Zambia", "ZMW"],
  ["ZW", "Zimbabwe", "USD"],
];

const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");

export const COUNTRIES: Country[] = RAW.map(([code, name, currency]) => ({ code, name, currency })).sort((a, b) =>
  plain(a.name).localeCompare(plain(b.name)),
);

export const COUNTRY_BY_CODE: Record<string, Country> = Object.fromEntries(COUNTRIES.map((c) => [c.code, c]));

export const DEFAULT_COUNTRY = "US";

export const POPULAR_COUNTRIES = ["US", "GB", "AU", "CA", "NZ", "DE", "FR", "NL", "SG", "IN"];

export function countryGroups(): { letter: string; countries: Country[] }[] {
  const groups: { letter: string; countries: Country[] }[] = [];
  for (const c of COUNTRIES) {
    const letter = plain(c.name)[0].toUpperCase();
    const last = groups[groups.length - 1];
    if (last?.letter === letter) last.countries.push(c);
    else groups.push({ letter, countries: [c] });
  }
  return groups;
}

const CARD_COUNTRIES: Record<string, string[]> = {
  "AMS - US/CA": ["US", "CA"],
  "AMS - LATAM": ["MX", "BR", "AR", "CL", "CO", "PE", "UY", "PY", "BO", "EC", "VE", "CR", "PA", "GT", "HN", "SV", "NI", "DO"],
  "APAC - ANZ": ["AU"],
  "APAC - Singapore/Hong Kong": ["SG", "HK"],
  "EMEA - France": ["FR"],
  "EMEA - Netherlands": ["NL"],
  "EMEA - Nordics": ["FI"],
  "EMEA - South Africa": ["ZA"],
  "EMEA - Switzerland": ["CH"],
  "EMEA - UK": ["GB"],
};

const CARD_BY_COUNTRY: Record<string, string> = Object.fromEntries(
  Object.entries(CARD_COUNTRIES).flatMap(([card, codes]) => codes.map((c) => [c, card])),
);

export const rateCardFor = (code: string): string | null => CARD_BY_COUNTRY[code] ?? null;

export function countryForLegacyRegion(region: string | null | undefined, currency: string): string {
  if (region && COUNTRY_BY_CODE[region]) return region;
  if (region && CARD_COUNTRIES[region]) return CARD_COUNTRIES[region][0];
  if (region === "OTHER" || !region) {
    const preferred = currency === "EUR" ? "DE" : DEFAULT_COUNTRY;
    if (COUNTRY_BY_CODE[preferred].currency === currency) return preferred;
    return COUNTRIES.find((c) => c.currency === currency)?.code ?? DEFAULT_COUNTRY;
  }
  return DEFAULT_COUNTRY;
}

export function countryParams(code: string): Partial<Params> {
  const c = COUNTRY_BY_CODE[code];
  return { roleRates: {}, hourlyRate: null, rateLocation: rateCardFor(code), currency: c.currency, fxRate: null, fxDate: null };
}
