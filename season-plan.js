/* Match-led suggestions, never a calendar writer. Dates/times are Europe/Zagreb.
   Callers must confirm the actual team week and fixture coverage before proposing it.
   completedWeeks means weeks of performed individual work, not elapsed calendar weeks. */
const SeasonPlan = (() => {
  'use strict';
  const HOUR = 3600000, DAY = 24 * HOUR, ZONE = 'Europe/Zagreb';
  const intensityValues = ['low', 'medium', 'high'];
  const sessionInfo = {
    A:{protocolId:'season-a',durationMin:55,beforeHours:72,afterHours:48},
    B:{protocolId:'season-b',durationMin:45,beforeHours:24,afterHours:24},
    C:{protocolId:'season-c',durationMin:20,beforeHours:12,afterHours:24}
  };
  const validDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && value >= '2000-01-01' && value <= '2100-12-31' && Number.isFinite(Date.parse(value + 'T12:00:00Z'))
    && new Date(value + 'T12:00:00Z').toISOString().slice(0,10) === value;
  const validTime = value => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
  const shift = (date, days) => new Date(Date.parse(date + 'T12:00:00Z') + days * DAY).toISOString().slice(0,10);
  const monday = date => shift(date, -((new Date(date + 'T12:00:00Z').getUTCDay() + 6) % 7));
  const integer = (value,min,max) => Number.isInteger(value) && value >= min && value <= max;
  const plain = value => value && typeof value === 'object' && !Array.isArray(value);
  const dateParts = new Intl.DateTimeFormat('en-CA', {timeZone:ZONE, year:'numeric', month:'2-digit',
    day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  function localStamp(stamp) {
    const parts = Object.fromEntries(dateParts.formatToParts(stamp).filter(p => p.type !== 'literal').map(p => [p.type,p.value]));
    return parts.year + '-' + parts.month + '-' + parts.day + 'T' + parts.hour + ':' + parts.minute;
  }
  function instant(date, time) {
    if (!validDate(date) || !validTime(time)) return null;
    const requested = date + 'T' + time, civil = Date.parse(requested + ':00Z');
    let stamp = civil;
    for (let i=0; i<3; i++) stamp += civil - Date.parse(localStamp(stamp) + ':00Z');
    return localStamp(stamp) === requested ? stamp : null;
  }
  function cleanTeamSession(row, start) {
    if (!plain(row) || !validDate(row.date) || row.date < start || row.date > shift(start,6)
      || !validTime(row.time) || instant(row.date,row.time) === null
      || !integer(row.durationMin,15,240) || !intensityValues.includes(row.intensity)) return null;
    return {date:row.date,time:row.time,durationMin:row.durationMin,intensity:row.intensity};
  }
  function cleanWeeks(input) {
    const out = {};
    if (!plain(input)) return out;
    for (const start of Object.keys(input).filter(validDate).sort().slice(-104)) {
      if (monday(start) !== start || !plain(input[start]) || !Array.isArray(input[start].sessions)) continue;
      const original = input[start].sessions, sessions = [], seen = new Set();
      let allValid = original.length <= 14;
      for (const row of original.slice(0,14)) {
        const clean = cleanTeamSession(row,start), key = clean && clean.date + '/' + clean.time;
        if (!clean || seen.has(key)) { allValid = false; continue; }
        seen.add(key); sessions.push(clean);
      }
      sessions.sort((a,b) => (a.date + a.time).localeCompare(b.date + b.time));
      out[start] = {confirmed:input[start].confirmed === true && allValid,sessions};
    }
    return out;
  }
  function cleanBreak(input) {
    if (!plain(input) || input.confirmed !== true || !validDate(input.from) || !validDate(input.to)
      || input.to < input.from || (Date.parse(input.to+'T12:00:00Z')-Date.parse(input.from+'T12:00:00Z'))/DAY >= 90) return null;
    return {from:input.from,to:input.to,confirmed:true};
  }
  function phaseFor(completedWeeks = [], {weekStart,breakPeriod} = {}) {
    const completed = Array.isArray(completedWeeks) ? [...new Set(completedWeeks.filter(d => validDate(d)
      && monday(d) === d && (!validDate(weekStart) || d < weekStart)))] : [];
    const week = completed.length + 1, blockWeek = (week - 1) % 4 + 1;
    const confirmedBreak=cleanBreak(breakPeriod),validWeek=validDate(weekStart),weekEnd=validWeek?shift(weekStart,6):null;
    // A transition crossing a week boundary keeps the whole affected week light.
    const transition=confirmedBreak&&validWeek&&confirmedBreak.from<=weekEnd&&confirmedBreak.to>=weekStart&&weekStart<shift(confirmedBreak.from,7);
    const inBreak=confirmedBreak&&validWeek&&confirmedBreak.from<=weekStart&&confirmedBreak.to>=weekEnd;
    const name = transition ? 'transition' : inBreak ? 'development' : 'competition';
    return {week,blockWeek,deload:blockWeek === 4,name};
  }
  function matchWindows(matches) {
    return matches.filter(m => plain(m) && validDate(m.date) && !['cancelled','canceled'].includes(m.status)).map(m => {
      const start = instant(m.date,validTime(m.time) ? m.time : '00:00');
      return {date:m.date,start,end:validTime(m.time) ? start + 120 * 60000 : instant(shift(m.date,1),'00:00'),status:m.status};
    }).filter(m => m.start !== null && m.end !== null);
  }
  function scheduleWeek(options = {}) {
    const {weekStart,teamConfirmed,teamSessions = [],matches = [],coverageUntil,completedWeeks = [],
      earliestDate,earliestAt,existingSessions = [],fixedSessions = [],adjacentTeamSessions = [],breakPeriod} = options;
    const requested = Array.isArray(options.requestedKeys) ? [...new Set(options.requestedKeys.filter(k=>['A','B','C'].includes(k)))]
      : options.requestedSessions === 3 ? ['A','B','C'] : ['A','B'];
    const phase = phaseFor(completedWeeks,{weekStart,breakPeriod});
    const result = {sessions:[],unscheduled:[],restDate:null,warnings:[],phase};
    const blocked = reason => ({...result,unscheduled:requested.map(key => ({key,reason}))});
    if (!validDate(weekStart) || monday(weekStart) !== weekStart) return blocked('Odaberi tjedan od ponedjeljka.');
    if (!requested.length) return result;
    const cleaned = cleanWeeks({[weekStart]:{confirmed:teamConfirmed,sessions:teamSessions}})[weekStart];
    if (!cleaned?.confirmed) return blocked('Najprije potvrdi dane, vrijeme i intenzitet ekipnih treninga za ovaj tjedan.');
    if (!Array.isArray(matches) || matches.length > 120 || matches.some(m => !plain(m) || !validDate(m.date)))
      return blocked('Provjeri datume utakmica prije slaganja tjedna.');
    const known = matchWindows(matches);
    if (known.some(m => m.status === 'postponed' && m.date >= shift(weekStart,-7) && m.date <= shift(weekStart,9)))
      return blocked('Utakmica je odgođena. Potvrdi novi termin prije slaganja tjedna.');
    const confirmedBreak=cleanBreak(breakPeriod);
    if (breakPeriod?.confirmed===true&&!confirmedBreak) return blocked('Potvrdi ispravne datume odmora, najviše 90 dana.');
    if (confirmedBreak && known.some(m => m.date >= confirmedBreak.from && m.date <= confirmedBreak.to))
      return blocked('Potvrđeni odmor preklapa se s utakmicom. Provjeri raspored.');
    let coverage = validDate(coverageUntil) ? coverageUntil : null;
    if (confirmedBreak && confirmedBreak.from <= (coverage?shift(coverage,1):weekStart)
      && (!coverage || confirmedBreak.to > coverage)) coverage = confirmedBreak.to;
    if (!coverage || coverage < weekStart) return blocked('Nedostaje potvrđen raspored utakmica za ovaj tjedan.');
    const coveredThrough = instant(shift(coverage,1),'00:00');
    if(!Array.isArray(adjacentTeamSessions)||adjacentTeamSessions.length>56
      ||adjacentTeamSessions.some(s=>!plain(s)||!validDate(s.date)||!cleanTeamSession(s,monday(s.date))))
      return blocked('Provjeri ekipne treninge u susjednim tjednima.');
    const teamRows=new Map();
    for(const s of [...cleaned.sessions,...adjacentTeamSessions]){
      const key=s.date+'/'+s.time,prior=teamRows.get(key);
      teamRows.set(key,prior?{...s,durationMin:Math.max(s.durationMin,prior.durationMin),
        intensity:intensityValues[Math.max(intensityValues.indexOf(s.intensity),intensityValues.indexOf(prior.intensity))]}:s);
    }
    const team = [...teamRows.values()].map(s => ({...s,start:instant(s.date,s.time),end:instant(s.date,s.time)+s.durationMin*60000}));
    if (!Array.isArray(existingSessions) || existingSessions.some(s => !plain(s) || !validDate(s.date))
      || !Array.isArray(fixedSessions) || fixedSessions.some(s=>!plain(s)||!validDate(s.date)))
      return blocked('Provjeri postojeće planirane treninge.');
    const existing = [...existingSessions,...fixedSessions.map(s=>({...s,fixed:true}))].map(s => {
      const at=instant(s.date,s.time),knownTime=at!==null&&integer(s.durationMin,1,360);
      return {...s,start:knownTime?at:instant(s.date,'00:00'),
        end:knownTime?at+s.durationMin*60000:instant(shift(s.date,1),'00:00')};
    });
    const dates = Array.from({length:7},(_,i) => shift(weekStart,i));
    const busyDate = d => {
      const start=instant(d,'00:00'),end=instant(shift(d,1),'00:00');
      return [...team,...known,...existing].some(s=>s.start<end&&s.end>start);
    };
    const restDates = dates.filter(d => !busyDate(d));
    if (!restDates.length) return blocked('Tjedan nema slobodan dan. Prvo oslobodi jedan dan za oporavak s ekipnim trenerom.');
    const nextMatch = known.filter(m => m.date >= weekStart).sort((a,b) => a.start-b.start)[0];
    const previousMatch = known.filter(m => m.date < weekStart).sort((a,b) => b.start-a.start)[0];
    const restScore = date => (previousMatch && date === shift(previousMatch.date,1) ? 100 : 0)
      + (nextMatch && date === shift(nextMatch.date,-1) ? 50 : 0) - dates.indexOf(date);
    const specs=plain(options.sessionSpecs)?options.sessionSpecs:{};
    const times = [...(Array.isArray(options.availableTimes) ? options.availableTimes : ['08:00','10:00','12:00','14:00','16:00','18:00','20:00']),
      ...requested.map(k=>specs[k]?.preferred?.time)]
      .filter(t => validTime(t) && t >= '06:00' && t <= '21:00').filter((t,i,a) => a.indexOf(t) === i);
    const compatible=(a,b)=>{
      if(a.date===b.date)return false;
      const development=phase.name==='development'&&['A','B'].includes(a.key)&&['A','B'].includes(b.key);
      const bothLower=a.heavyLegs&&b.heavyLegs;
      return development||bothLower ? Math.min(a.end,b.end)+48*HOUR<=Math.max(a.start,b.start) : Math.abs(a.start-b.start)>=24*HOUR;
    };
    const candidates = (key, restDate) => {
      const spec=plain(specs[key])?specs[key]:{};
      if(Object.hasOwn(spec,'durationMin')&&!integer(spec.durationMin,1,360))return [];
      const lowerBody=typeof spec.heavyLegs==='boolean'?spec.heavyLegs:key==='A'||key==='B'&&phase.name==='development';
      const easy=!lowerBody&&(typeof spec.easy==='boolean'?spec.easy:key==='C');
      const info = key==='B'&&phase.name==='development' ? {...sessionInfo.A,protocolId:'season-b',durationMin:60}
        : {...sessionInfo[key],...(phase.name==='transition'&&key!=='C'?{durationMin:key==='A'?45:40}:{})};
      info.beforeHours=lowerBody?72:easy?12:24;info.afterHours=lowerBody?48:24;
      if(spec.durationMin)info.durationMin=spec.durationMin;
      const list=[];
      for (const date of dates) for (const time of times) {
        if (date === restDate || (validDate(earliestDate) && date < earliestDate) || known.some(m => m.date === date)
          || existing.some(s => s.date === date)) continue;
        const start=instant(date,time), end=start + info.durationMin*60000;
        if (start === null || (Number.isFinite(earliestAt) && start < earliestAt)
          || localStamp(end).slice(0,10) !== date || coveredThrough < end + info.beforeHours*HOUR) continue;
        if (existing.some(s => start < s.end && end > s.start)) continue;
        if (existing.some(s=>s.fixed&&!compatible({key,date,start,end,heavyLegs:lowerBody},
          {...s,heavyLegs:typeof s.heavyLegs==='boolean'?s.heavyLegs:true}))) continue;
        if (known.some(m => start < m.end + info.afterHours*HOUR && end + info.beforeHours*HOUR > m.start)) continue;
        // Keep the calendar/Danas match policy as well as exact kickoff buffers:
        // loaded sessions skip adjacent match days; heavy legs need four days.
        if (!easy && known.some(m=>m.date===shift(date,-1)||m.date===shift(date,1))) continue;
        if (lowerBody && known.some(m=>m.date>date&&m.date<shift(date,4))) continue;
        if (lowerBody && known.some(m=>m.date>=weekStart&&m.date<date)
          && known.some(m=>m.date>date&&m.date<=shift(weekStart,6))) continue;
        const dayTeam = team.filter(s => s.date === date);
        if (lowerBody && dayTeam.some(s => s.intensity === 'high')) continue;
        if (easy && dayTeam.some(s => s.intensity !== 'low')) continue;
        // Separate the end of one session and start of the next by six hours.
        if (team.some(s => start < s.end + 6*HOUR && end + 6*HOUR > s.start)) continue;
        const next=known.filter(m => m.start > end).sort((a,b) => a.start-b.start)[0];
        const ideal = key === 'A' ? 96 : key === 'B' ? 120 : 24;
        const hours = next ? (next.start-end)/HOUR : ideal;
        const preferred=spec.preferred?.date===date&&spec.preferred?.time===time;
        const score = (preferred?1000:0)+100 - Math.abs(hours-ideal)/8 - (dayTeam.some(s => s.intensity === 'high')?20:0) - times.indexOf(time)*0.1;
        list.push({key,date,time,start,end,durationMin:info.durationMin,protocolId:info.protocolId,score,heavyLegs:lowerBody,
          warnings:key === 'B' && dayTeam.some(s => s.intensity === 'high') ? ['Danas je i težak ekipni trening; preskoči dodatni rad ako oporavak nije dobar.'] : []});
      }
      return list.sort((a,b) => b.score-a.score);
    };
    let best = null;
    for (const restDate of restDates) {
      const a = requested.includes('A')?candidates('A',restDate):[], b = requested.includes('B')?candidates('B',restDate):[];
      const c = requested.includes('C')?candidates('C',restDate):[];
      for (const first of [null,...a]) for (const second of [null,...b]) {
        if (first && second && !compatible(first,second)) continue;
        const sessions=[first,second].filter(Boolean),third=c.find(s=>sessions.every(other=>compatible(other,s)));
        if(third)sessions.push(third);
        const score=sessions.reduce((n,s)=>n+(s.key==='C'?10000:100000)+s.score,0)+restScore(restDate);
        if (!best || score > best.score) best={sessions,restDate,score};
      }
    }
    result.restDate=best.restDate;
    result.sessions=best.sessions;
    for (const key of requested) if (!result.sessions.some(s=>s.key===key)) result.unscheduled.push({key,reason:key === 'A'
      ? 'Nema sigurnog termina: potrebno je 48 h nakon utakmice, najmanje 4 dana i 72 h prije iduće, razmak od ekipe i dan oporavka.'
      : key === 'B' ? 'Nema slobodnog termina uz utakmice, ekipne treninge i dan oporavka.'
        : 'Aktivacija je izborna; ovaj tjedan nema dodatnog termina uz očuvan oporavak.'});
    result.sessions = result.sessions.sort((a,b)=>a.start-b.start).map(({start,end,score,heavyLegs,...session})=>session);
    result.warnings.push('Prijedlog provjeri nakon objave ekipnog rasporeda; promjena utakmice traži novi raspored.');
    if (phase.deload) result.warnings.push('Četvrti odrađeni tjedan: oko 30 % manje radnih serija, bez povećanja težine.');
    if (phase.name==='transition') result.warnings.push('Prijelaz nakon natjecanja: laganiji tjedan, bez eksplozivnog bloka i povećanja težine.');
    if (phase.name==='development') result.warnings.push('Potvrđena stanka: dva treninga cijelog tijela uz najmanje 48 h između njih.');
    return result;
  }
  function buildProtocols(options = {}) {
    const {catalog,hipVariant='gentle',completedWeeks=[],weekStart,breakPeriod} = options;
    const phase=phaseFor(completedWeeks,{weekStart,breakPeriod}), early=phase.week<=2, rir=early?3:2;
    const targets={},warnings=[];
    const item=(exId,sets,reps,rest,section,note='',extra={}) => ({exId,sets,reps,sec:30,rest,kg:0,
      measure:'sets',sides:!!catalog?.[exId]?.sides,section,note,...extra});
    const work=(id,sets,min,max,rest,section,note='') => item(id,sets,min,rest,section,note,{targetRir:rir,_range:[min,max]});
    const preparation=()=>[
      item('lagano-trcanje',1,1,15,'Priprema','Lagano; razgovor bez zadihanosti. Ako trčanje ne odgovara, hodaj.',{measure:'time',sec:300}),
      item('most',1,10,30,'Priprema','Ugoden raspon, bez štipanja u kuku.'),
      item('band-pull-apart',1,12,20,'Priprema'),
      item('dead-bug',1,6,30,'Priprema','Lakša varijanta: dotakni petom pod uz savijeno koljeno; bez forsiranja kuka.')
    ];
    const hip=hipVariant==='short-lever'
      ? item('kopenhagen-kratka',1,1,45,'Kuk i trup','Samo već poznata, bezbolna varijanta koju si uskladio s fizioterapeutom.',{measure:'time',sec:15})
      : item('adukcija-na-boku',early?1:2,8,45,'Kuk i trup','Kontrolirano, mali ugodan raspon; stani ako se vrati bol u preponi.');
    const recipes={
      'season-a':{name:'Sezona A · jakost i eksplozivnost',tag:'Individualno',home:null,
        desc:'Oko 45–55 min. Prije glavne vježbe 2–3 postupno teže pripremne serije. Skokove/bacanja radi svjež; stani kad brzina ili tehnika padne. Težinu odaberi uz zadani RIR. Ugodan raspon kuka; ne forsiraj dubinu.',items:[
          ...preparation(),
          item('med-ball-chest-pass',3,4,60,'Eksplozivnost','Brzo bacanje, pun odmor; bez rada do umora.'),
          work('goblet-squat',early?2:3,5,6,150,'Jakost','Dubinu prilagodi ugodnom rasponu kuka; 2–3 lakše pripremne serije prije radnih.'),
          work('rdl',2,6,8,120,'Jakost','Kukove pomakni unatrag, bez forsiranja istezanja ili boli; kreni s lakšom šipkom.'),
          work('bench-press',2,6,8,120,'Gornji dio','Prvo lakše pripremne serije; ostavi zadanu rezervu.'),
          work('trx-row',2,8,10,90,'Gornji dio'),
          work('single-leg-calf-raise',2,10,12,60,'Potpora')
        ]},
      'season-b':{name:'Sezona B · gornji dio i kuk',tag:'Individualno',home:null,
        desc:'Oko 40–50 min. Kontrolirana ponavljanja uz 2–3 ponavljanja rezerve. Kuk i prepone optereti samo bezbolno. Ovaj trening ne uključuje dodatne intervale ni teški rad nogu.',items:[
          ...preparation(),
          work('db-bench-press',3,8,10,90,'Mišićna masa'),
          work('db-row',3,8,10,90,'Mišićna masa'),
          work('db-overhead-press',2,8,10,90,'Mišićna masa'),
          work('face-pull-cord',2,12,15,60,'Mišićna masa'),
          item('most',2,10,45,'Kuk i trup','Podigni kukove bez izvijanja leđa; ugodan raspon.'),hip,
          item('pallof-press',2,8,45,'Kuk i trup','Mirna zdjelica; lagani otpor bez napinjanja prepona.')
        ]},
      'season-c':{name:'Sezona C · lagana aktivacija',tag:'Izborno',home:null,
        desc:'15–20 min po potrebi. Lagani rad, bez umaranja i bez novih zahtjevnih vježbi. Preskoči ako ekipa već ima ovu aktivaciju ili ako ti treba odmor.',items:[
          item('lagano-trcanje',1,1,30,'Priprema','Razgovorni tempo; po potrebi hodanje.',{measure:'time',sec:360}),
          item('band-pull-apart',2,12,30,'Aktivacija'),
          item('most',2,10,30,'Aktivacija','Samo ugodan raspon.'),
          item('bocno-hodanje',1,8,45,'Aktivacija','Lagani otpor; kratki koraci bez boli.'),
          item('pallof-press',1,8,45,'Aktivacija'),
          item('knee-to-wall',1,8,20,'Pokretljivost'),
          item('open-book',1,6,20,'Pokretljivost')
        ]}
    };
    if (phase.name==='transition') {
      recipes['season-a'].items=recipes['season-a'].items.filter(i=>i.section!=='Eksplozivnost');
      recipes['season-a'].name='Sezona A · prijelaz i oporavak';
      recipes['season-a'].desc='Oko 35–45 min. Lagani, poznati pokreti u ugodnom rasponu; bez eksplozivnog bloka i povećanja težine. Ostavi najmanje 3 ponavljanja rezerve.';
      recipes['season-b'].desc='Oko 30–40 min. Lagani gornji dio i potpora kuku, bez povećanja težine; ostavi najmanje 3 ponavljanja rezerve.';
      for(const id of ['season-a','season-b'])for(const dose of recipes[id].items)if(dose.targetRir!=null)dose.targetRir=Math.max(3,dose.targetRir);
    } else if (phase.name==='development') {
      const b=recipes['season-b'];
      b.name='Sezona B · cijelo tijelo i mišićna masa';
      b.desc='Oko 50–60 min u potvrđenoj stanci bez utakmica. Prije opterećenja nogu 2–3 lakše pripremne serije. Ugodan raspon kuka, bez forsiranja dubine. Dva dana odmaka od drugog treninga snage; nema dodatnih intervala.';
      b.items=b.items.filter(i=>i.exId!=='db-overhead-press');
      b.items.splice(preparation().length,0,
        work('split-cucanj',2,6,8,120,'Jakost','Kontrolirano, samo do ugodne dubine. Započni bez utega ako pokret nije redovit dio treninga.'),
        work('rdl',2,6,8,120,'Jakost','Bez forsiranja istezanja; ostavi zadanu rezervu i održavaj miran trup.'));
    }
    for (const [id,recipe] of Object.entries(recipes)) {
      targets[id]={};
      if ((phase.deload || phase.name==='transition') && id!=='season-c') {
        const eligible=recipe.items.filter(i=>i.section!=='Priprema'),total=eligible.reduce((n,i)=>n+i.sets,0);
        const wanted=Math.max(eligible.length,Math.round(total*0.7));
        for(let left=total-wanted;left>0;left--) {
          const largest=eligible.slice().sort((a,b)=>b.sets-a.sets).find(i=>i.sets>1);
          if(!largest)break;largest.sets--;
        }
        recipe.desc='Smanjen obujam: oko 30 % manje radnih serija. Bez povećanja težine. '+recipe.desc;
      }
      for (const dose of recipe.items) {
        if (catalog && !Object.hasOwn(catalog,dose.exId)) warnings.push('U knjižnici nedostaje vježba: '+dose.exId);
        if (dose._range) targets[id][dose.exId]={repsMin:dose._range[0],repsMax:dose._range[1],sets:dose.sets,targetRir:dose.targetRir,progressible:true};
        delete dose._range;
      }
    }
    return {protocols:recipes,targets,phase,warnings:[...new Set(warnings)]};
  }
  function nextLoad({exId,target,exposures=[],deload=false} = {}) {
    const kg=Number.isFinite(target?.kg)?target.kg:0;
    const hold=reason=>({action:'hold',kg,reason});
    if (deload) return hold('Tjedan smanjenog obujma: zadrži težinu.');
    if (typeof exId!=='string' || !exId || !plain(target) || !integer(target.sets,1,10) || !integer(target.repsMax,1,60)
      || kg<=0 || !Number.isFinite(target.increment) || target.increment<=0 || target.increment>10)
      return hold('Prvo potvrdi radnu težinu i najmanji korak povećanja.');
    if (target.increment / kg > 0.1000001) return hold('Korak opreme je prevelik. Zadrži težinu ili odaberi manji korak do 10 %.');
    const minRir=Math.max(2,Number.isFinite(target.targetRir)?target.targetRir-0.5:2);
    if (!Array.isArray(exposures)) return hold('Nedostaju dva potpuna zapisa.');
    const relevant=exposures.filter(e=>plain(e)&&e.exId===exId&&e.source==='individual'&&validDate(e.date))
      .sort((a,b)=>b.date.localeCompare(a.date));
    const dates=[...new Set(relevant.map(e=>e.date))].slice(0,2),recent=relevant.filter(e=>dates.includes(e.date));
    if(dates.length<2)return hold('Potrebna su dva odrađena treninga iste vježbe na ovoj težini.');
    for(const exposure of recent){
      const sets=Array.isArray(exposure.sets)?exposure.sets.filter(s=>!s?.warmup):[];
      if(sets.length<target.sets || sets.some(s=>!plain(s)||s.done!==true||!Number.isFinite(s.kg)||Math.abs(s.kg-kg)>0.001
        || !integer(s.reps,target.repsMax,100) || !Number.isFinite(s.rir)||s.rir<minRir||s.rir>10))
        return hold('Zadrži težinu dok u dva treninga sve radne serije ne dosegnu gornji broj ponavljanja uz zadani RIR i najmanje 2 ponavljanja rezerve.');
    }
    return {action:'increase',kg:Math.round((kg+target.increment)*100)/100,
      reason:'Dva potpuna treninga na gornjem broju ponavljanja uz zadani RIR i najmanje 2 ponavljanja rezerve: povećaj za najmanji korak.'};
  }
  return {validDate,validTime,shift,monday,instant,cleanWeeks,cleanBreak,phaseFor,scheduleWeek,buildProtocols,nextLoad};
})();
if (typeof module !== 'undefined' && module.exports) module.exports = SeasonPlan;
