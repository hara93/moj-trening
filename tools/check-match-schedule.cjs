'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const M = require('../match-schedule.js');
const manifest = M.GAJ_2627, first = '2026-11-21', last = '2026-11-29';
const fixture = extra => ({ ...manifest.fixtures[first], ...extra });
const freeze = value => { if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value); } return value; };

test('verified autumn fixtures retain local kickoff, opponent, venue side and source', () => {
  const rows = M.cleanFixtures(manifest.fixtures);
  assert.deepEqual(Object.keys(rows), [first, last]);
  assert.equal(rows[first].time, '13:30'); assert.equal(rows[first].home, false);
  assert.equal(rows[last].time, '11:30'); assert.equal(rows[last].home, true);
  assert.equal(rows[first].opponent, 'NK Zagreb City'); assert.equal(rows[last].opponent, 'GSNK Mladost Petrinja');
  assert.equal(rows[first].timezone, 'Europe/Zagreb'); assert.equal(rows[last].round, 15);
  assert.equal(manifest.coverageEnd, last); assert.equal(manifest.springPublished, false);
});

test('sanitizer rejects invalid civil dates, impossible times, unknown timezone and non-official URLs', () => {
  for (const day of ['2026-02-29', '2026-04-31', '2026-11-21T00:00:00Z', '1999-12-31', '2101-01-01', '__proto__']) {
    assert.deepEqual(M.cleanFixtures({ [day]:fixture() }), {}, day);
  }
  for (const time of ['24:00', '12:60', '9:30', 1330]) assert.deepEqual(M.cleanFixtures({ [first]:fixture({ time }) }), {});
  for (const source of ['http://semafor.hns.family/a', 'https://semafor.hns.family.evil.test/a', 'https://semafor.hns.family@evil.test/a', 'https://evil.test/?hns.family', 'https://semafor.hns.family\\@evil.test/a', 'javascript:alert(1)']) {
    assert.deepEqual(M.cleanFixtures({ [first]:fixture({ source }) }), {}, source);
  }
  assert.deepEqual(M.cleanFixtures({ [first]:fixture({ timezone:'UTC' }) }), {});
  assert.deepEqual(M.cleanFixtures({ [first]:fixture({ home:'false' }) }), {});
  assert.deepEqual(M.cleanFixtures({ [first]:fixture({ opponent:' '.repeat(3) }) }), {});
  assert.deepEqual(M.cleanFixtures({ [first]:fixture({ opponent:'a'.repeat(121) }) }), {});
  assert.deepEqual(M.cleanFixtures({ [first]:fixture({ opponent:'NK\nClub' }) }), {});
});

test('optional metadata is bounded and arbitrary fixture fields are discarded', () => {
  const rows = M.cleanFixtures({ [first]:fixture({ round:0, season:'x'.repeat(25), competition:'x'.repeat(121), verifiedOn:'2026-02-30', privateNote:'private', timezone:undefined }) });
  assert.deepEqual(rows[first], { time:'13:30', opponent:'NK Zagreb City', home:false, source:manifest.source, timezone:'Europe/Zagreb' });
  assert.equal(M.cleanFixtures({ '2028-02-29':fixture() })['2028-02-29'].time, '13:30');
  for (const input of [null, [], 7, 'fixtures']) assert.deepEqual(M.cleanFixtures(input), {});
});

test('manual match edits retain local time without retaining an official verification claim', () => {
  for (const source of [undefined, '']) {
    const rows = M.cleanFixtures({ [first]:fixture({source,time:'14:15'}) });
    assert.equal(rows[first].time, '14:15');
    assert.equal(rows[first].source, undefined); assert.equal(rows[first].verifiedOn, undefined);
    assert.equal(rows[first].opponent, 'NK Zagreb City'); assert.equal(rows[first].timezone, 'Europe/Zagreb');
  }
  const timeOnly = M.cleanFixtures({ [first]:{time:'20:00',home:true} });
  assert.deepEqual(timeOnly[first], {time:'20:00',opponent:'Utakmica',home:true,timezone:'Europe/Zagreb'});
});

test('unknown kickoff remains explicitly unknown for manual and official fixtures', () => {
  for (const time of [undefined, '']) {
    const manual = M.cleanFixtures({ [first]:{time,opponent:'Local club',home:false} });
    assert.equal(manual[first].time, ''); assert.equal(manual[first].verifiedOn, undefined);
    const official = M.cleanFixtures({ [first]:fixture({time}) });
    assert.equal(official[first].time, ''); assert.equal(official[first].verifiedOn, '2026-11-17');
  }
});

test('explicit installation preserves manual dates, plans, checks and unrelated preferences without mutation', () => {
  const before = freeze({ matchDay:6, sound:false, matchDates:{ '2026-11-18':1, '2026-12-06':0, '2026-10-04':1 },
    planDates:{ '2026-11-18':[{kind:'protocol',id:'own',to:'2026-11-18',extra:true}] },
    morningChecks:{ '2026-11-17':{energy:4} }, ownSetting:42,
    matchFixtures:{ '2026-12-20':fixture({opponent:'Existing club'}) } });
  const after = M.install(before, manifest, '2026-11-17');
  assert.equal(after.matchDay, -1); assert.equal(before.matchDay, 6);
  assert.deepEqual(after.matchDates, { ...before.matchDates, [first]:1, [last]:1 });
  assert.deepEqual(after.planDates, before.planDates); assert.deepEqual(after.morningChecks, before.morningChecks);
  assert.equal(after.sound, false); assert.equal(after.ownSetting, 42);
  assert.equal(after.matchFixtures['2026-12-20'].opponent, 'Existing club');
  assert.equal(after.matchScheduleImports[manifest.id], 1);
});

test('repeat import is idempotent and never resurrects a manually removed fixture', () => {
  const once = M.install({}, manifest, '2026-11-17');
  assert.deepEqual(M.install(once, manifest, '2026-11-17'), once);
  const edited = { ...once, matchDates:{ ...once.matchDates, [first]:0 }, matchFixtures:{ [last]:once.matchFixtures[last] } };
  assert.deepEqual(M.install(edited, manifest, '2026-11-18'), edited);
  const removed = { ...once, matchDates:{ [last]:1 }, matchFixtures:{} };
  assert.deepEqual(M.install(removed, manifest, '2026-11-18'), removed);
});

test('past matches are not added and an expired package leaves the standing schedule unchanged', () => {
  const current = { matchDay:6, matchDates:{'2026-11-08':1} };
  const later = M.install(current, manifest, '2026-11-22');
  assert.equal(later.matchDates[first], undefined); assert.equal(later.matchDates[last], 1);
  assert.equal(later.matchFixtures[first], undefined);
  assert.deepEqual(M.install(current, manifest, '2026-11-30'), current);
  assert.equal(M.install(current, manifest, last).matchDates[last], 1);
  assert.throws(() => M.install(current, manifest, '2026-02-30'), TypeError);
  assert.throws(() => M.install(current, {id:'__proto__',fixtures:manifest.fixtures}, first), TypeError);
});

test('exact fixture schedule does not invent a game on Sundays or in the winter break', () => {
  const after = M.install({matchDay:6}, manifest, '2026-11-17');
  const isMatch = day => after.matchDates[day] === 1 || (after.matchDates[day] !== 0 && (new Date(day+'T12:00:00Z').getUTCDay()+6)%7 === after.matchDay);
  assert.equal(isMatch(first), true); assert.equal(isMatch(last), true);
  for (const day of ['2026-11-22','2026-12-06','2027-01-10']) assert.equal(isMatch(day), false);
});

test('civil dates and local kickoff values remain identical across host timezones and DST boundaries', () => {
  const original = process.env.TZ;
  try {
    for (const zone of ['Europe/Zagreb','Pacific/Honolulu','Pacific/Kiritimati']) {
      process.env.TZ = zone;
      const dates = M.cleanFixtures({'2027-03-28':fixture({time:'01:30'}),'2027-10-31':fixture({time:'13:30'})});
      assert.deepEqual(Object.keys(dates), ['2027-03-28','2027-10-31']);
      assert.equal(dates['2027-03-28'].time, '01:30'); assert.equal(dates['2027-10-31'].time, '13:30');
      assert.equal(M.install({}, manifest, '2026-11-17').matchFixtures[first].time, '13:30');
    }
  } finally { if (original === undefined) delete process.env.TZ; else process.env.TZ = original; }
});
