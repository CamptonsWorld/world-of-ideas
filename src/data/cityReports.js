// Each city's own page for reporting a street problem. We never file a report
// for anyone; "Spot something" sends people here (src/spots/).
//
// Every address was opened and checked on 2026-12-21: it's the city's page (or
// the request system the city's page links to) and you can report from it.
// To add a city, check its page the same way. `names` are other ways people
// write the city; `kinds` are straight-to-the-form links where the city has them.
// A city that isn't here gets a web search for its official page.
export const CITY_REPORTS = [
    // Phoenix area and Arizona first.
    { city: 'Phoenix', state: 'AZ', name: 'myPHX311', url: 'https://myphx311.phoenix.gov/',
      kinds: { streetlight: 'https://myphx311.phoenix.gov/street_light/', pothole: 'https://myphx311.phoenix.gov/streetmaintenance/', graffiti: 'https://myphx311.phoenix.gov/graffiti/' } },
    { city: 'Tempe', state: 'AZ', name: 'Tempe 311', url: 'https://www.tempe.gov/government/communication-and-marketing/tempe-311' },
    { city: 'Mesa', state: 'AZ', name: 'Mesa CityLink', url: 'https://mesaaz.citysourced.com/' },
    { city: 'Scottsdale', state: 'AZ', name: 'ScottsdaleEZ', url: 'https://eservices.scottsdaleaz.gov/ez/Request/Submit' },
    { city: 'Glendale', state: 'AZ', name: 'GlendaleOne', url: 'https://glendaleone.com/G1/' },
    { city: 'Chandler', state: 'AZ', name: 'Contact Chandler', url: 'https://www.chandleraz.gov/contact-chandler-form' },
    { city: 'Gilbert', state: 'AZ', name: 'Gilbert 311', url: 'https://gilbertaz.gov/government/gilbert-311' },
    { city: 'Tucson', state: 'AZ', name: 'Tucson 311', url: 'https://www.tucsonaz.gov/Residents/311-Service-Request-Portal' },
    // Other big US cities.
    { city: 'New York', state: 'NY', name: 'NYC 311', url: 'https://portal.311.nyc.gov/report-problems/', names: ['New York City', 'NYC', 'Brooklyn', 'Queens', 'Manhattan', 'Bronx', 'The Bronx', 'Staten Island'] },
    { city: 'Los Angeles', state: 'CA', name: 'MyLA311', url: 'https://lacity.gov/myla311' },
    { city: 'San Diego', state: 'CA', name: 'Get It Done', url: 'https://www.sandiego.gov/get-it-done',
      kinds: { pothole: 'https://getitdone.sandiego.gov/TSWNewReport?type=Pothole', dumping: 'https://getitdone.sandiego.gov/TSWNewReport?type=Illegal%20Dumping' } },
    { city: 'San Francisco', state: 'CA', name: 'SF311', url: 'https://www.sf.gov/topics--311-online-services',
      kinds: { pothole: 'https://www.sf.gov/report-pothole-and-street-issues/', streetlight: 'https://www.sf.gov/report-problem-streetlight/', graffiti: 'https://www.sf.gov/report-graffiti-issues/', dumping: 'https://www.sf.gov/report-illegal-dumping-activity/' } },
    { city: 'Chicago', state: 'IL', name: 'CHI 311', url: 'https://www.chicago.gov/city/en/depts/311.html' },
    { city: 'Houston', state: 'TX', name: 'Houston 311', url: 'https://311.houstontx.gov/' },
    { city: 'Austin', state: 'TX', name: 'Austin 3-1-1', url: 'https://www.austintexas.gov/services/submit-3-1-1-request' },
    { city: 'Seattle', state: 'WA', name: 'Find It, Fix It', url: 'https://www.seattle.gov/customer-service-bureau/find-it-fix-it-mobile-app' },
];

const STATES = { AZ: 'arizona', NY: 'new york', CA: 'california', IL: 'illinois', TX: 'texas', WA: 'washington' };
const norm = (s) => String(s || '').toLowerCase().replace(/[.’']/g, '').replace(/^city of /, '').trim();

/**
 * Where to report `kind` in `place` ("Phoenix, Arizona", "Phoenix, AZ").
 * { name, url, official }: official is false when it's a search for the page.
 * A town needs its state to match, so Glendale, California never gets Arizona's page.
 */
export function cityReport(place, kind = '', search = 'report a street problem') {
    const [town, region = ''] = String(place || '').split(',').map(norm);
    const hit = CITY_REPORTS.find((c) => [c.city, ...(c.names || [])].some((n) => norm(n) === town)
        && [c.state.toLowerCase(), STATES[c.state]].includes(region));
    if (hit) return { name: hit.name, url: hit.kinds?.[kind] || hit.url, official: true };
    return { name: '', url: `https://duckduckgo.com/?q=${encodeURIComponent(`${String(place || '').trim()} city government ${search}`)}`, official: false };
}
