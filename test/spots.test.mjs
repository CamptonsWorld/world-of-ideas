// "Spot something": where a report goes, and which days people can pick.
// Run: npm run test:spots
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CITY_REPORTS, cityReport } from '../src/data/cityReports.js';
import { KIND_BY_ID, SPOT_KINDS, meetDays } from '../src/spots/kinds.js';

test('a known city gives its own page, however the state is written', () => {
  for (const place of ['Phoenix, AZ', 'Phoenix, Arizona', 'phoenix, arizona', 'City of Phoenix, AZ']) {
    const r = cityReport(place, 'graffiti');
    assert.equal(r.official, true, place);
    assert.equal(r.url, 'https://myphx311.phoenix.gov/graffiti/');
  }
  assert.equal(cityReport('Phoenix, AZ', 'leak').url, 'https://myphx311.phoenix.gov/');
  assert.equal(cityReport('Brooklyn, New York').name, 'NYC 311');
});

test('a town with the same name elsewhere never gets the wrong city', () => {
  for (const place of ['Glendale, California', 'Phoenix, Oregon', 'Houston', 'Mesa, Colorado', '']) {
    const r = cityReport(place, 'pothole');
    assert.equal(r.official, false, place);
    assert.match(r.url, /^https:\/\/duckduckgo\.com\/\?q=/);
  }
});

test('every city page is https, and every direct link is for a city repair', () => {
  for (const c of CITY_REPORTS) {
    for (const url of [c.url, ...Object.values(c.kinds || {})]) assert.match(url, /^https:\/\//, c.city);
    for (const kind of Object.keys(c.kinds || {})) assert.equal(KIND_BY_ID[kind]?.lane, 'city', `${c.city}: ${kind}`);
  }
  assert.ok(SPOT_KINDS.every((k) => ['neighbors', 'city'].includes(k.lane)));
});

test('the days offered are weekend days, at least two days away and inside the month the database allows', () => {
  for (let n = 0; n < 14; n += 1) {
    const now = new Date(2026, 11, 21 + n, 15, 30);
    const days = meetDays(now);
    assert.equal(days.length, 3);
    for (const d of days) {
      assert.ok([0, 6].includes(d.getDay()));
      assert.ok(d - now > 36 * 36e5 && d - now < 31 * 864e5);
    }
  }
});
