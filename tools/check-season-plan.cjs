'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const model=require('../season-plan.js');
const ctx={window:{}};vm.runInNewContext(fs.readFileSync(require.resolve('../data.js'),'utf8'),ctx);
const catalog=ctx.window.SEED.exercises;
const HOUR=3600000;
const team=(date,intensity='medium',time='18:00')=>({date,time,durationMin:90,intensity});
const standard=()=>({weekStart:'2026-11-16',teamConfirmed:true,coverageUntil:'2026-11-29',
  teamSessions:[team('2026-11-16','low'),team('2026-11-17','high'),team('2026-11-18'),team('2026-11-20','low')],
  matches:[{date:'2026-11-15',time:'14:00',status:'played'},{date:'2026-11-22',time:'14:00'},{date:'2026-11-29',time:'14:00'}]});
test('date and clock validation rejects overflow and keeps Zagreb daylight-saving hours',()=>{
  for(const date of ['2026-02-29','2026-13-01','2026-00-01','2026-11-31','not-a-date','__proto__'])assert.equal(model.validDate(date),false,date);
  assert.equal(model.validDate('2028-02-29'),true);
  assert.equal(model.validTime('24:00'),false);
  assert.equal(model.instant('2026-03-29','02:30'),null,'clock skipped when DST starts');
  assert.equal(model.instant('2026-03-29','12:00')-model.instant('2026-03-28','12:00'),23*HOUR);
  assert.equal(model.instant('2026-10-25','12:00')-model.instant('2026-10-24','12:00'),25*HOUR);
});
test('stored team weeks are bounded, plain and cannot remain confirmed after a bad row is removed',()=>{
  const original=JSON.parse('{"__proto__":{"confirmed":true,"sessions":[]},"2026-11-16":{"confirmed":true,"sessions":[]}}');
  original['2026-11-16'].sessions=[team('2026-11-16'),team('2026-11-23')];
  const before=JSON.stringify(original),clean=model.cleanWeeks(original);
  assert.deepEqual(Object.keys(clean),['2026-11-16']);
  assert.equal(clean['2026-11-16'].confirmed,false);assert.equal(clean['2026-11-16'].sessions.length,1);
  assert.equal(JSON.stringify(original),before);
  assert.equal(model.cleanWeeks({'2026-11-16':{confirmed:true,sessions:[team('2026-11-16'),team('2026-11-16')]}})['2026-11-16'].confirmed,false);
  assert.equal(model.cleanWeeks({'2026-11-16':{confirmed:true,sessions:[]}})['2026-11-16'].confirmed,true,'explicitly empty team week is allowed');
});
test('nothing is scheduled without a complete confirmed team week and verified fixture coverage',()=>{
  const o=standard();
  for(const change of [{teamConfirmed:false},{teamSessions:[{date:'2026-11-17',time:'18:00'}]},{coverageUntil:null},{matches:[{date:'invalid'}]}])
    assert.equal(model.scheduleWeek({...o,...change}).sessions.length,0,JSON.stringify(change));
  assert.equal(model.scheduleWeek({...o,matches:[...o.matches,{date:'2026-11-22',status:'postponed'}]}).sessions.length,0);
});
test('a valid week fits two individual sessions around full matches and team practice, and keeps a rest day',()=>{
  const o=standard(),before=JSON.stringify(o),plan=model.scheduleWeek(o);
  assert.equal(plan.sessions.length,2);assert.equal(plan.unscheduled.length,0);
  assert.equal(JSON.stringify(o),before,'planning has no storage mutations');
  assert.ok(plan.restDate);assert.ok(!o.teamSessions.some(s=>s.date===plan.restDate));
  assert.ok(!o.matches.some(m=>m.date===plan.restDate));
  for(const s of plan.sessions){
    assert.notEqual(s.date,plan.restDate);
    const start=model.instant(s.date,s.time),end=start+s.durationMin*60000;
    for(const t of o.teamSessions){const at=model.instant(t.date,t.time),until=at+t.durationMin*60000;
      assert.ok(end+6*HOUR<=at||start>=until+6*HOUR,'six-hour end/start gap');}
    if(s.key==='A'){
      assert.ok(start>=model.instant('2026-11-15','16:00')+48*HOUR);
      assert.ok(end+72*HOUR<=model.instant('2026-11-22','14:00'));
      assert.ok(!o.teamSessions.some(t=>t.date===s.date&&t.intensity==='high'));
    }
  }
});
test('optional activation never steals the rest day or forces a third workout into a congested week',()=>{
  const o=standard(),plan=model.scheduleWeek({...o,requestedSessions:3});
  assert.equal(plan.sessions.length,3);assert.equal(plan.sessions.find(s=>s.key==='C').durationMin,20);
  const hard={...o,requestedSessions:3,teamSessions:[team('2026-11-16'),team('2026-11-17','high'),team('2026-11-18'),team('2026-11-19','high'),team('2026-11-20')]};
  const p=model.scheduleWeek(hard);assert.ok(p.sessions.length<3);assert.ok(p.unscheduled.some(s=>s.key==='C'));
  assert.ok(!p.sessions.some(s=>s.date===p.restDate));
  const noRest={...o,teamSessions:Array.from({length:6},(_,i)=>team(model.shift(o.weekStart,i)))};
  assert.equal(model.scheduleWeek(noRest).sessions.length,0);
});
test('existing individual sessions and starts already in the past cannot be overwritten',()=>{
  const o=standard(),first=model.scheduleWeek(o),reserved=first.sessions[0].date;
  const p=model.scheduleWeek({...o,existingSessions:[{date:reserved}]});
  assert.ok(!p.sessions.some(s=>s.date===reserved));assert.notEqual(p.restDate,reserved);
  const earliestAt=model.instant('2026-11-18','15:00');
  for(const s of model.scheduleWeek({...o,earliestAt}).sessions)assert.ok(model.instant(s.date,s.time)>=earliestAt);
});
test('remaining keys preserve valid slots and actual edited duration and lower-body classification',()=>{
  const o=standard(),original=model.scheduleWeek(o),b=original.sessions.find(s=>s.key==='B');
  const onlyB=model.scheduleWeek({...o,requestedKeys:['B'],sessionSpecs:{B:{durationMin:90,heavyLegs:false,preferred:b}}});
  assert.deepEqual(onlyB.sessions.map(s=>s.key),['B']);assert.equal(onlyB.sessions[0].date,b.date);
  assert.equal(onlyB.sessions[0].time,b.time);assert.equal(onlyB.sessions[0].durationMin,90);
  assert.deepEqual(model.scheduleWeek({...o,requestedKeys:[]}).sessions,[]);
  const heavy=model.scheduleWeek({...o,requestedKeys:['B'],sessionSpecs:{B:{durationMin:60,heavyLegs:true}}});
  assert.ok(heavy.sessions.every(s=>s.date==='2026-11-18'),'edited B legs obey the four-day guard');
  const long=model.scheduleWeek({...o,requestedKeys:['A'],sessionSpecs:{A:{durationMin:240}},
    teamSessions:o.teamSessions.map(s=>s.date==='2026-11-18'?{...s,time:'16:00'}:s)});
  assert.equal(long.sessions.length,0,'actual four-hour duration cannot use the default 55-minute gap');
});
test('fixed neighboring strength sessions preserve 48-hour end/start recovery',()=>{
  const o={weekStart:'2026-12-07',teamConfirmed:true,teamSessions:[],matches:[],coverageUntil:'2026-12-20',
    requestedKeys:['A'],availableTimes:['08:00'],fixedSessions:[{key:'B',date:'2026-12-06',time:'20:00',durationMin:60,heavyLegs:true}]};
  const p=model.scheduleWeek(o);assert.equal(p.sessions.length,1);
  assert.ok(model.instant(p.sessions[0].date,p.sessions[0].time)>=model.instant('2026-12-06','21:00')+48*HOUR);
});
test('team recovery uses neighboring weeks and crosses midnight with an exact six-hour boundary',()=>{
  const base={weekStart:'2026-12-07',teamConfirmed:true,teamSessions:[],matches:[],coverageUntil:'2026-12-20',
    requestedKeys:['B'],availableTimes:['06:00'],sessionSpecs:{B:{durationMin:45,preferred:{date:'2026-12-07',time:'06:00'}}}};
  const late={date:'2026-12-06',time:'23:00',durationMin:120,intensity:'medium'};
  const blocked=model.scheduleWeek({...base,adjacentTeamSessions:[late]});
  assert.ok(blocked.sessions.every(s=>s.date!=='2026-12-07'),'five-hour gap after midnight is rejected');
  assert.notEqual(blocked.restDate,'2026-12-07','practice crossing midnight occupies the rest day');
  const exact=model.scheduleWeek({...base,adjacentTeamSessions:[{...late,time:'22:00'}]});
  assert.equal(exact.sessions[0].date,'2026-12-07');assert.equal(exact.sessions[0].time,'06:00');
  assert.equal(model.scheduleWeek({...base,adjacentTeamSessions:[{...late,time:'bad'}]}).sessions.length,0);
});
test('unknown kickoff is reserved conservatively and missing future coverage does not imply a winter break',()=>{
  const o=standard(),p=model.scheduleWeek({...o,matches:o.matches.map(({time,...m})=>m)});
  const a=p.sessions.find(s=>s.key==='A');
  if(a){const end=model.instant(a.date,a.time)+a.durationMin*60000;
    assert.ok(end+72*HOUR<=model.instant('2026-11-22','00:00'));
    assert.ok(model.instant(a.date,a.time)>=model.instant('2026-11-16','00:00')+48*HOUR);}
  const empty={weekStart:'2026-11-30',teamConfirmed:true,teamSessions:[],matches:[],coverageUntil:'2026-11-29'};
  assert.equal(model.scheduleWeek(empty).sessions.length,0);
  assert.equal(model.phaseFor([],{weekStart:'2026-11-30'}).name,'competition');
  const approved={from:'2026-11-30',to:'2026-12-20',confirmed:true};
  const q=model.scheduleWeek({...empty,breakPeriod:approved});assert.equal(q.sessions.length,2);assert.equal(q.phase.name,'transition');
  assert.equal(model.scheduleWeek({...empty,breakPeriod:approved,matches:[{date:'2026-12-06',time:'14:00'}]}).sessions.length,0);
});
test('training phase counts distinct performed weeks, excluding current/future dates; calendar gaps do not progress it',()=>{
  const done=['2026-10-05','2026-10-19','2026-11-02','2026-11-02','bad','2026-11-17','2027-01-04'];
  assert.deepEqual(model.phaseFor(done,{weekStart:'2026-11-16'}),{week:4,blockWeek:4,deload:true,name:'competition'});
  assert.equal(model.phaseFor([],{weekStart:'2027-05-17'}).week,1);
});
test('only explicit bounded breaks activate transition and development, and known matches invalidate a break',()=>{
  const period={from:'2026-11-30',to:'2027-02-27',confirmed:true};
  assert.deepEqual(model.cleanBreak({...period,medical:'never persisted'}),period);
  assert.equal(model.cleanBreak({...period,to:'2027-02-28'}),null,'at most 90 inclusive days');
  for(const p of [{...period,confirmed:false},{...period,to:'2026-11-29'},{...period,from:'2026-11-31'}])assert.equal(model.cleanBreak(p),null);
  const transition=model.buildProtocols({catalog,weekStart:'2026-11-30',breakPeriod:period});
  assert.equal(transition.phase.name,'transition');
  assert.ok(!transition.protocols['season-a'].items.some(i=>i.section==='Eksplozivnost'));
  assert.ok(transition.protocols['season-a'].items.filter(i=>i.targetRir!=null).every(i=>i.targetRir>=3));
  const development=model.buildProtocols({catalog,weekStart:'2026-12-07',breakPeriod:period});
  assert.equal(development.phase.name,'development');assert.deepEqual(development.warnings,[]);
  assert.ok(development.protocols['season-b'].items.some(i=>i.exId==='split-cucanj'));
  assert.ok(development.protocols['season-b'].items.some(i=>i.exId==='rdl'));
  const opts={weekStart:'2026-12-07',breakPeriod:period,teamConfirmed:true,teamSessions:[],matches:[]};
  const plan=model.scheduleWeek(opts),strength=plan.sessions.filter(s=>['A','B'].includes(s.key));
  assert.equal(strength.length,2);assert.equal(strength.find(s=>s.key==='B').durationMin,60);
  const [first,second]=strength.map(s=>({start:model.instant(s.date,s.time),end:model.instant(s.date,s.time)+s.durationMin*60000}));
  assert.ok(second.start-first.end>=48*HOUR);
  assert.equal(model.scheduleWeek({...opts,matches:[{date:'2027-01-10',time:'14:00'}]}).sessions.length,0,'future known match inside declared break cannot be ignored');
  assert.equal(model.scheduleWeek({...opts,breakPeriod:{...period,to:'2027-06-01'}}).sessions.length,0);
  assert.equal(model.phaseFor([],{weekStart:'2027-03-01',breakPeriod:period}).name,'competition');
});
test('development B respects heavy-leg match buffers and avoids a heavy team day',()=>{
  const breakPeriod={from:'2026-11-30',to:'2026-12-12',confirmed:true};
  const options={weekStart:'2026-12-07',breakPeriod,teamConfirmed:true,teamSessions:[team('2026-12-09','high')],
    coverageUntil:'2026-12-20',matches:[{date:'2026-12-13',time:'14:00'}]};
  // The development phase applies only to complete weeks of the confirmed break.
  assert.equal(model.scheduleWeek(options).phase.name,'competition');
  const valid={...options,breakPeriod:{...breakPeriod,to:'2026-12-13'},matches:[{date:'2026-12-14',time:'14:00'}]};
  const p=model.scheduleWeek(valid);assert.equal(p.phase.name,'development');
  for(const s of p.sessions.filter(s=>['A','B'].includes(s.key))){
    assert.notEqual(s.date,'2026-12-09');
    assert.ok(model.instant(s.date,s.time)+s.durationMin*60000+72*HOUR<=model.instant('2026-12-14','14:00'));
  }
});
test('season suggestions obey the existing shared calendar and Danas match policy',()=>{
  const Today=require('../today-model.js');
  const o=standard();
  for(const options of [o,{...o,teamSessions:[]},{...o,matches:[{date:'2026-11-16',time:'08:00'},{date:'2026-11-22',time:'20:00'}],teamSessions:[]}]) {
    const plan=model.scheduleWeek(options);
    for(const s of plan.sessions){
      const next=options.matches.filter(m=>m.date>=s.date).sort((a,b)=>a.date.localeCompare(b.date))[0];
      const prev=options.matches.filter(m=>m.date<s.date).sort((a,b)=>b.date.localeCompare(a.date))[0];
      const days=(a,b)=>Math.round((Date.parse(a+'T12:00:00Z')-Date.parse(b+'T12:00:00Z'))/86400000);
      const between=options.matches.some(m=>m.date>=o.weekStart&&m.date<s.date)&&options.matches.some(m=>m.date>s.date&&m.date<=model.shift(o.weekStart,6));
      assert.equal(Today.matchRule({gap:next?days(next.date,s.date):null,since:prev?days(s.date,prev.date):null,
        between,heavy:s.key==='A',easy:s.key==='C'}),'',JSON.stringify(s));
    }
  }
  const thursday={...o,teamSessions:[],earliestAt:model.instant('2026-11-19','06:00')};
  assert.ok(!model.scheduleWeek(thursday).sessions.some(s=>s.key==='A'),'72 hours alone cannot override calendar day-three rule');
});
test('recipes use real catalog exercises and safe dose fields, preserve side work, and never automatically choose long-lever Copenhagen',()=>{
  const p=model.buildProtocols({catalog}),ids=Object.keys(p.protocols);
  assert.deepEqual(ids,['season-a','season-b','season-c']);assert.deepEqual(p.warnings,[]);
  for(const protocol of Object.values(p.protocols))for(const it of protocol.items){
    assert.ok(catalog[it.exId],it.exId);assert.equal(it.sides,!!catalog[it.exId].sides,it.exId);
    assert.ok(it.sets>=1&&it.sets<=10);assert.ok(it.rest>=0&&it.rest<=300);assert.ok(it.note.length<=300);
    assert.equal(it.kg,0,'no invented starting loads');assert.notEqual(it.exId,'kopenhagen-duga');
    if(it.targetRir!=null)assert.ok(it.targetRir>=2);
  }
  assert.ok(!p.protocols['season-c'].items.some(it=>['nordic-curl','kopenhagen-duga','depth-jump','intervali-30-30'].includes(it.exId)));
  assert.ok(model.buildProtocols({catalog,hipVariant:'short-lever'}).protocols['season-b'].items.some(it=>it.exId==='kopenhagen-kratka'));
  const normal=model.buildProtocols({catalog,completedWeeks:['2026-10-05','2026-10-12']}),deload=model.buildProtocols({catalog,completedWeeks:['2026-10-05','2026-10-12','2026-10-19']});
  for(const id of ['season-a','season-b']){
    const sets=p=>p.protocols[id].items.filter(i=>i.section!=='Priprema').reduce((n,i)=>n+i.sets,0);
    assert.ok(sets(deload)<sets(normal));assert.ok(Math.abs(sets(deload)/sets(normal)-0.7)<0.07);
  }
});
const target={sets:2,repsMax:10,kg:20,increment:1};
const exposure=(date,patch={})=>({exId:'db-bench-press',source:'individual',date,sets:Array.from({length:2},()=>({done:true,reps:10,kg:20,rir:2,...patch}))});
test('load suggestion needs two distinct fully completed exposures with real RIR at the same load',()=>{
  const args={exId:'db-bench-press',target,exposures:[exposure('2026-11-03'),exposure('2026-11-10')]};
  assert.equal(model.nextLoad(args).kg,21);assert.equal(model.nextLoad(args).action,'increase');
  for(const patch of [{rir:null},{rir:undefined},{rir:1},{reps:9},{done:false},{kg:18}])
    assert.equal(model.nextLoad({...args,exposures:[exposure('2026-11-03'),exposure('2026-11-10',patch)]}).action,'hold',JSON.stringify(patch));
  assert.equal(model.nextLoad({...args,exposures:[exposure('2026-11-10'),exposure('2026-11-10')]}).action,'hold');
  assert.equal(model.nextLoad({...args,exposures:[...args.exposures,exposure('2026-11-10',{done:false})]}).action,'hold','duplicate-day records cannot hide an incomplete exposure');
  assert.equal(model.nextLoad({...args,exposures:args.exposures.map(e=>({...e,source:'team'}))}).action,'hold');
  assert.equal(model.nextLoad({...args,deload:true}).action,'hold');
  assert.equal(model.nextLoad({...args,target:{...target,increment:5}}).action,'hold','equipment jump above ten per cent');
  assert.equal(model.nextLoad({...args,target:{...target,kg:0}}).action,'hold','unconfirmed weight');
  assert.equal(model.nextLoad({...args,target:{...target,targetRir:3}}).action,'hold','RIR 2 is below the prescribed RIR 3 threshold');
  assert.equal(model.nextLoad({...args,target:{...target,targetRir:3},exposures:[exposure('2026-11-03',{rir:2.5}),exposure('2026-11-10',{rir:2.5})]}).action,'increase','same half-repetition tolerance as the existing reserve rule');
  assert.equal(model.nextLoad({...args,target:{...target,targetRir:1},exposures:[exposure('2026-11-03',{rir:1.5}),exposure('2026-11-10',{rir:1.5})]}).action,'hold','the season minimum remains RIR 2');
});
