/* Official fixtures are civil dates in Croatia, never UTC-converted calendar days. */
const MatchSchedule = (() => {
  const timezone = 'Europe/Zagreb';
  const plain = value => !!value && typeof value === 'object' && !Array.isArray(value);
  const owns = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
  const validDate = value => {
    if (typeof value !== 'string' || !/^(20\d\d|2100)-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(value + 'T12:00:00Z');
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  };
  const text = (value, limit) => typeof value === 'string' && value.trim().length > 0 && value.trim().length <= limit && !/[\u0000-\u001f\u007f]/.test(value) ? value.trim() : null;
  const officialSource = value => typeof value === 'string' && value.length <= 600 &&
    /^https:\/\/(?:semafor\.)?hns\.family(?:\/[^\s\\]*)?$/i.test(value);

  function cleanFixtures(input) {
    const result = {};
    if (!plain(input)) return result;
    for (const day of Object.keys(input).sort().slice(0, 1000)) {
      const fixture = input[day];
      if (!validDate(day) || !plain(fixture)) continue;
      const time = fixture.time === undefined || fixture.time === '' ? '' : fixture.time;
      const source = fixture.source === undefined || fixture.source === '' ? '' : fixture.source;
      if (typeof time !== 'string' || (time !== '' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) ||
          typeof fixture.home !== 'boolean' || (source !== '' && !officialSource(source)) ||
          (fixture.timezone !== undefined && fixture.timezone !== timezone)) continue;
      const opponent = fixture.opponent === undefined || fixture.opponent === '' ? 'Utakmica' : text(fixture.opponent, 120);
      if (!opponent) continue;
      const row = { time, opponent, home:fixture.home, timezone };
      if (source) row.source = source;
      const competition = text(fixture.competition, 120), season = text(fixture.season, 24);
      if (competition) row.competition = competition;
      if (season) row.season = season;
      if (Number.isInteger(fixture.round) && fixture.round >= 1 && fixture.round <= 100) row.round = fixture.round;
      if (source && validDate(fixture.verifiedOn)) row.verifiedOn = fixture.verifiedOn;
      result[day] = row;
    }
    return result;
  }

  const source = 'https://semafor.hns.family/natjecanja/114608014/treca-nl-centar-2627/detaljno/';
  const GAJ_2627 = Object.freeze({
    id:'gaj-mace-2026-27-2026-11-17',
    club:'NK Gaj Mače',
    season:'2026/27',
    verifiedOn:'2026-11-17',
    coverageEnd:'2026-11-29',
    springPublished:false,
    source,
    fixtures:Object.freeze({
      '2026-11-21':Object.freeze({ time:'13:30', opponent:'NK Zagreb City', home:false, source,
        competition:'Treća NL Centar', round:14, season:'2026/27', verifiedOn:'2026-11-17', timezone }),
      '2026-11-29':Object.freeze({ time:'11:30', opponent:'GSNK Mladost Petrinja', home:true, source,
        competition:'Treća NL Centar', round:15, season:'2026/27', verifiedOn:'2026-11-17', timezone })
    })
  });

  // Called only by an explicit import action. A manifest revision is applied once so a
  // later manual removal stays removed; a newly verified revision needs a new ID.
  function install(settings, manifest = GAJ_2627, today) {
    if (!validDate(today)) throw new TypeError('Datum uvoza nije valjan.');
    if (!plain(manifest) || typeof manifest.id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,119}$/.test(manifest.id)) {
      throw new TypeError('Raspored utakmica nije valjan.');
    }
    const current = plain(settings) ? settings : {};
    const imports = plain(current.matchScheduleImports) ? current.matchScheduleImports : {};
    if (owns(imports, manifest.id) && imports[manifest.id] === 1) return { ...current };
    const fixtures = cleanFixtures(manifest.fixtures);
    const future = Object.keys(fixtures).filter(day => day >= today);
    // An expired or empty package must not turn off the user's standing match day.
    if (!future.length) return { ...current };
    const matchDates = { ...(plain(current.matchDates) ? current.matchDates : {}) };
    const matchFixtures = { ...cleanFixtures(current.matchFixtures) };
    for (const day of future) { matchDates[day] = 1; matchFixtures[day] = fixtures[day]; }
    return { ...current, matchDay:-1, matchDates, matchFixtures,
      matchScheduleImports:{ ...imports, [manifest.id]:1 } };
  }

  return { timezone, validDate, cleanFixtures, GAJ_2627, install };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = MatchSchedule;
