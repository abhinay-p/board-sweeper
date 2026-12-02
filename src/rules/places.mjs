/**
 * Where a posting is: in the United States or not, and in a few regions
 * profiles commonly ask for.
 */

/** @type {Record<string, string>} */
const STATES = { AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming' };
const STATE_NAME = new RegExp(`\\b(${Object.values(STATES).join('|')})\\b`, 'i');
const STATE_CODE = new RegExp(`(?:^|[,\\s(/-])(${Object.keys(STATES).join('|')})(?=$|[,\\s)/;.-])`);
/** Foreign for certain, whatever else the text says. */
const FOREIGN = /\b(canada|quebec|québec|british columbia|alberta|saskatchewan|manitoba|nova scotia|toronto|montreal|montréal|ottawa|calgary|edmonton|mississauga|markham|kitchener|mexico(?! beach)(?!,? (?:mo|ny|pa))|monterrey|guadalajara|brazil|brasil|são paulo|sao paulo|argentina|chile|colombia|costa rica|united kingdom|\buk\b|gbr|england|scotland|ireland|germany|deutschland|münchen|stuttgart|france|spain|barcelona|portugal|italy|italia|netherlands|amsterdam|eindhoven|belgium|switzerland|zurich|zürich|austria|sweden|stockholm|norway|denmark|copenhagen|finland|helsinki|poland|polska|krakow|kraków|wroclaw|romania|bucharest|hungary|budapest|czech|prague|serbia|belgrade|greece|turkey|türkiye|israel|tel aviv|haifa|uae|dubai|abu dhabi|saudi|egypt|nigeria|kenya|south africa|india|bengaluru|bangalore|hyderabad|pune|gurgaon|gurugram|noida|chennai|mumbai|china|beijing|shanghai|shenzhen|hong kong|taiwan|taipei|hsinchu|taichung|japan|tokyo|osaka|korea|seoul|singapore|malaysia|penang|vietnam|hanoi|ho chi minh|thailand|bangkok|philippines|manila|indonesia|jakarta|australia|sydney|new zealand|auckland)\b/i;
/** Foreign unless a US state says otherwise (Paris, TX; Dublin, CA; Ontario, CA). */
const ABROAD = /\b(ontario|london|cambridge|bristol|manchester|oxford|dublin|berlin|munich|hamburg|frankfurt|paris|madrid|lisbon|milan|rome|vienna|warsaw|athens|geneva|delhi|melbourne|waterloo|vancouver|lima|naples|wales)\b/i;
const US = /\b(united states|usa|u\.s\.a?\.?|us)\b/i;
const US_CITY = /\b(san francisco|los angeles|new york|nyc|brooklyn|san diego|san jose|palo alto|mountain view|menlo park|sunnyvale|santa clara|cupertino|redwood city|san mateo|south san francisco|oakland|berkeley|fremont|irvine|el segundo|torrance|hawthorne|long beach|culver city|santa monica|pasadena|costa mesa|seattle|bellevue|redmond|portland|denver|boulder|austin|dallas|houston|chicago|boston|philadelphia|pittsburgh|atlanta|miami|detroit|minneapolis|phoenix|tempe|salt lake city|washington,? d\.?c|arlington|silicon valley|bay area)\b/i;

/** @param {string} loc @returns {boolean|null} */
const isUs = (loc) => {
  if (/outside the US/.test(loc) || /\bvancouver,? (?:bc|ca)\b/i.test(loc)) return false;
  if (/,\s*(?:QC|ON|BC|AB|MB|SK|NS|NB|NL|PE)\s*(?:,|\(|$)/.test(loc)) return false;
  if (FOREIGN.test(loc) && !/\bnew mexico\b/i.test(loc)) return US.test(loc) && !/\b(?:non|outside)[- ]/i.test(loc) ? true : false;
  if (US.test(loc) || STATE_NAME.test(loc) || STATE_CODE.test(loc) || US_CITY.test(loc)) return true;
  return ABROAD.test(loc) ? false : null;
};

/**
 * 'us' when any location is in the US, 'abroad' when all are elsewhere, else 'unknown'.
 * @param {string[]} locations
 * @returns {'us'|'abroad'|'unknown'}
 */
export function country(locations) {
  const r = locations.filter(Boolean).map(isUs);
  if (r.includes(true)) return 'us';
  return r.length && r.every((x) => x === false) ? 'abroad' : 'unknown';
}

/** @param {RegExp} re */
const anyLoc = (re) => (/** @type {string[]} */ locs) => locs.some((l) => re.test(l ?? ''));
/** @param {string[]} locs */
export const inCalifornia = (locs) => locs.some((l) => /\bcalifornia\b/i.test(l ?? '') || /(?:^|[,\s-])CA(?=$|[,\s)/;.-])/.test(l ?? '') || (/\b(san francisco|los angeles|san diego|san jose|palo alto|mountain view|menlo park|sunnyvale|santa clara|cupertino|redwood city|san mateo|oakland|berkeley|irvine|el segundo|torrance|hawthorne|long beach|culver city|santa monica|pasadena|costa mesa|bay area|silicon valley)\b/i.test(l ?? '') && !FOREIGN.test(l ?? '')));
export const inNewYorkState = anyLoc(/\bnew york\b|(?:^|[,\s-])NY(?=$|[,\s)/;.-])|\bnyc\b|brooklyn|manhattan(?! beach)/i);
export const inNycArea = anyLoc(/\bnew york(?:,| city|$|\s*\(|\s*-|;)|\bnyc\b|brooklyn|manhattan(?! beach)|queens|bronx|staten island|jersey city|hoboken|westchester|white plains|purchase, n|armonk|yonkers|new york, n/i);
export const inSocal = anyLoc(/\b(los angeles|el segundo|hawthorne|long beach|torrance|redondo beach|manhattan beach|gardena|carson|culver city|santa monica|venice|playa vista|burbank|glendale|pasadena|van nuys|chatsworth|north hollywood|hollywood|west hollywood|beverly hills|calabasas|woodland hills|northridge|santa clarita|valencia|sylmar|monrovia|azusa|pomona|irvine|costa mesa|newport beach|huntington beach|seal beach|anaheim|santa ana|orange, c|fullerton|brea|tustin|lake forest|aliso viejo|orange county|san diego|carlsbad|poway|la jolla|vista, c|oceanside|escondido|riverside|corona|ontario, ca|rancho cucamonga|san bernardino|redlands|inland empire|santa barbara|goleta|ventura|oxnard|camarillo|thousand oaks|westlake village|moorpark|simi valley|ventura county|socal|southern california)\b/i);
