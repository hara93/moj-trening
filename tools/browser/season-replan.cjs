'use strict';
// All mutations use the app UI in an isolated browser and synthetic backups.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {artifacts,engine,fixture:baseFixture,launch,serve,openQuit}=require('./runtime.cjs');
const SeasonPlan=require('../../season-plan.js'),MatchSchedule=require('../../match-schedule.js');
const WEEK='2026-11-23',AID='season-20261123-a',BID='season-20261123-b',OWN='replan-own-workout';
const fixed=new Date('2026-11-17T12:00:00+01:00'),records=[];
const action=(page,name)=>page.locator('[data-a="'+name+'"]');
const record=(name,detail={})=>{records.push({name,...detail});console.log(name,JSON.stringify(detail));};
const settings=page=>page.evaluate(()=>JSON.parse(localStorage.getItem('mt.settings')));
const data=page=>page.evaluate(()=>JSON.parse(localStorage.getItem('mt.data.v1')));
const stored=async page=>({settings:await settings(page),data:await data(page)});
const position=(state,id)=>{
  const rows=[];
  for(const [origin,list] of Object.entries(state.settings.planDates||{}))for(const row of list)if(row.id===id&&row.to)rows.push({origin,date:row.to,time:state.settings.seasonTimes?.[id]||state.data.protocols[id]?.seasonTime,extra:row.extra,n:row.n||0});
  return rows;
};
const pending=(state,id)=>state.settings.seasonPending?.[id];
function fixture({partial=false,timeOnly=false}={}) {
  const d=baseFixture();
  for(const p of Object.values(d.protocols))p.days=[];
  for(const f of Object.values(d.field))f.days=[];
  const templates=SeasonPlan.buildProtocols({catalog:d.exercises,weekStart:WEEK}).protocols;
  d.protocols[AID]={...templates['season-a'],id:AID,name:'Moj sačuvani A · izmijenjen',days:[],seasonWeek:WEEK,seasonKey:'A',seasonTime:timeOnly?'16:00':'10:00'};
  d.protocols[AID].items[0].note='Moja vlastita uputa ostaje sačuvana.';
  d.protocols[BID]={...templates['season-b'],id:BID,name:'Moj sačuvani B',days:[],seasonWeek:WEEK,seasonKey:'B',seasonTime:'10:00'};
  d.protocols[OWN]={id:OWN,name:'Moj ručno planirani trening',days:[],items:[{exId:'dead-bug',measure:'sets',sets:1,reps:6,sec:30,rest:20,kg:0,sides:true}]};
  const adate=timeOnly?'2026-11-23':'2026-11-24';
  d.settings={sound:false,vibration:false,playerGuideSeen:true,matchDay:-1,seasonRequested:2,seasonSetupVersion:0,seasonLinked:{},
    matchDates:{'2026-11-29':1,'2027-01-12':1,...(timeOnly?{'2026-11-21':1}:{})},
    matchFixtures:{'2026-11-29':MatchSchedule.GAJ_2627.fixtures['2026-11-29'],...(timeOnly?{'2026-11-21':MatchSchedule.GAJ_2627.fixtures['2026-11-21']}:{})},
    matchScheduleImports:{[MatchSchedule.GAJ_2627.id]:1},teamWeeks:{[WEEK]:{confirmed:true,sessions:[]}},
    seasonPending:{},seasonTimes:{},seasonBreak:null,morningChecks:{},
    planDates:{[adate]:[{kind:'protocol',id:AID,to:adate,extra:true}],
      '2026-11-26':[{kind:'protocol',id:BID,to:'2026-11-26',extra:true}],
      '2026-11-25':[{kind:'protocol',id:OWN,to:'2026-11-25',extra:true}]}};
  if(partial)d.log.unshift({historyId:'replan-partial',kind:'protocol',refId:AID,name:d.protocols[AID].name,
    at:new Date('2026-11-16T10:00:00+01:00').getTime(),secs:300,srpe:4,items:[{
      exId:'bench-press',section:'Snaga',measure:'sets',sets:2,setsDone:1,done:false,reps:6,repsList:[6],kg:20,kgList:[20],rirList:[3],sides:false,sideCounts:[1]}]});
  return d;
}
function unscheduledFixture(){
  const d=fixture();delete d.protocols[AID];delete d.protocols[BID];
  d.settings.planDates={'2026-11-25':d.settings.planDates['2026-11-25']};
  d.settings.teamWeeks={};return d;
}
async function home(page){
  await page.reload({waitUntil:'domcontentloaded'});await page.getByRole('heading',{name:'Bok, Tomislav',exact:true}).waitFor();
  if(await page.evaluate(()=>!!localStorage.getItem('mt.play'))){
    const offer=page.locator('.sheet[data-kind="resume"]');await offer.waitFor();
    await page.keyboard.press('Escape');await offer.waitFor({state:'hidden'});
  }
}
async function importData(page,d){
  await home(page);await action(page,'dataSheet').click();
  await page.locator('#importFile').setInputFiles({name:'season-replan-synthetic.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(d))});
  await action(page,'restoreApply').click();await action(page,'restoreApply').waitFor({state:'hidden'});
}
async function calendar(page,date){
  await home(page);await page.getByRole('button',{name:'Moj pregled',exact:true}).click();await page.getByRole('button',{name:'Kalendar',exact:true}).click();
  if(date)await page.locator('[data-a="monthDate"][data-date="'+date+'"]').click();
}
async function season(page){await calendar(page,WEEK);await action(page,'seasonOpen').click();await page.locator('[data-season-day="'+WEEK+'"]').waitFor();}
async function team(page,days){
  for(const row of await page.locator('[data-season-day]').all()){
    const date=await row.getAttribute('data-season-day'),enabled=days.includes(date);
    await row.locator('[data-season-active]').setChecked(enabled);
    if(enabled){await row.locator('[data-season-time]').fill('10:00');await row.locator('[data-season-duration]').fill('90');await row.locator('[data-season-intensity]').selectOption('high');}
  }
  await page.locator('#season-confirmed').check();await action(page,'seasonPreview').click();
}
async function backup(page){
  await home(page);await action(page,'dataSheet').click();
  const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('dialog').locator('[data-a="exportData"]').click()]);
  const file=path.join(artifacts,'season-replan-'+engine+'-backup.json');await download.saveAs(file);return JSON.parse(fs.readFileSync(file,'utf8'));
}
async function refuseSettings(page,on){await page.evaluate(on=>{
  if(!window.replanRealSetItem)window.replanRealSetItem=Storage.prototype.setItem;
  Storage.prototype.setItem=on?function(key,value){if(key==='mt.settings')throw new DOMException('Synthetic full storage','QuotaExceededError');return window.replanRealSetItem.call(this,key,value);}:window.replanRealSetItem;
},on);}
function preserved(before,after){
  assert.deepEqual(after.data.protocols,before.data.protocols,'rescheduling must preserve edited exercises and names');
  assert.deepEqual(after.data.log,before.data.log,'rescheduling must preserve all recorded work');
  assert.deepEqual(position(after,OWN),position(before,OWN),'manual workout stays where the user placed it');
  assert.equal(after.settings.matchDates['2027-01-12'],1,'unrelated manual match survives');
}
function movedOrHeld(before,after,id){
  assert.ok(pending(after,id)||JSON.stringify(position(before,id))!==JSON.stringify(position(after,id)),id+' must move or await a safe slot');
  assert.ok(position(after,id).length<=1,id+' cannot be duplicated');
  if(pending(after,id)){assert.equal(position(after,id).length,0);assert.ok(pending(after,id).reason);}
}

async function run(){
  const host=await serve();let browser;
  try{
    browser=await launch();const context=await browser.newContext({viewport:{width:375,height:850},isMobile:true,hasTouch:true,locale:'hr-HR',timezoneId:'Europe/Zagreb',reducedMotion:'reduce',serviceWorkers:'block',acceptDownloads:true});
    await context.addInitScript(()=>Object.defineProperty(navigator,'canShare',{configurable:true,value:()=>false}));
    const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(7000);
    await page.clock.setFixedTime(fixed);await page.goto(host.url,{waitUntil:'domcontentloaded'});

    await importData(page,fixture());const original=await stored(page);await season(page);
    await team(page,['2026-11-24']);let changed=await stored(page);movedOrHeld(original,changed,AID);preserved(original,changed);
    const allDays=Array.from({length:7},(_,i)=>SeasonPlan.shift(WEEK,i));
    await team(page,allDays);const held=await stored(page);
    for(const id of [AID,BID]){assert.ok(pending(held,id));assert.equal(position(held,id).length,0);}
    assert.match(await page.locator('.season').innerText(),/Čeka termin/);
    preserved(original,held);
    const heldBackup=await backup(page);await importData(page,heldBackup);const restoredHeld=await stored(page);
    assert.deepEqual(restoredHeld.settings.seasonPending,held.settings.seasonPending);assert.deepEqual(restoredHeld.settings.seasonTimes,held.settings.seasonTimes);
    await season(page);await team(page,[]);const freed=await stored(page);
    for(const id of [AID,BID]){assert.equal(position(freed,id).length,1);assert.equal(pending(freed,id),undefined);}
    preserved(original,freed);record('team conflicts move or hold existing workouts; freeing the week restores the same IDs after backup');

    await importData(page,heldBackup);await calendar(page,'2026-12-01');await action(page,'monthAdd').click();
    await page.locator('[data-a="monthPick"][data-id="'+AID+'"]').click();
    assert.equal(position(await stored(page),AID).length,1);assert.equal(pending(await stored(page),AID),undefined);
    await action(page,'monthUndo').click();const undonePlacement=await stored(page);
    assert.equal(position(undonePlacement,AID).length,0);assert.deepEqual(pending(undonePlacement,AID),pending(held,AID));
    await season(page);await team(page,[]);const freedAfterUndo=await stored(page);
    assert.equal(position(freedAfterUndo,AID).length,1);assert.equal(pending(freedAfterUndo,AID),undefined);preserved(original,freedAfterUndo);
    record('undoing a manual replacement restores pending ownership and the workout returns when the week is freed');

    await importData(page,heldBackup);await calendar(page,'2026-12-01');await action(page,'monthAdd').click();
    await page.locator('[data-a="monthPick"][data-id="'+AID+'"]').click();
    let manuallyPlaced=await stored(page);assert.equal(position(manuallyPlaced,AID).length,1);assert.equal(position(manuallyPlaced,AID)[0].date,'2026-12-01');
    assert.equal(pending(manuallyPlaced,AID),undefined,'manual replacement owns the ID and clears its former pending occurrence');
    await page.locator('[data-a="monthMenu"][data-id="'+AID+'"]').click();await page.locator('[data-a="monthSkip"][data-id="'+AID+'"]').click();
    await season(page);await team(page,[]);manuallyPlaced=await stored(page);
    assert.equal(position(manuallyPlaced,AID).length,0);assert.equal(pending(manuallyPlaced,AID),undefined);
    assert.equal(position(manuallyPlaced,BID).length,1);preserved(original,manuallyPlaced);
    record('manual replacement and later removal cannot resurrect the old pending occurrence');

    await importData(page,fixture());await season(page);const beforeQuota=await stored(page);
    await refuseSettings(page,true);await team(page,allDays);assert.deepEqual(await stored(page),beforeQuota);await refuseSettings(page,false);
    record('refused settings save changes neither context nor derived calendar');

    await importData(page,fixture());const beforeMatch=await stored(page);await calendar(page,'2026-11-29');await action(page,'matchEdit').click();
    await page.locator('#fixture-date').fill('2026-11-24');await page.locator('#fixture-time').fill('12:00');await action(page,'fixtureSave').click();
    const movedMatch=await stored(page);assert.notEqual(movedMatch.settings.matchDates['2026-11-29'],1);assert.equal(movedMatch.settings.matchDates['2026-11-24'],1);
    assert.equal(movedMatch.settings.matchFixtures['2026-11-24'].time,'12:00');movedOrHeld(beforeMatch,movedMatch,AID);preserved(beforeMatch,movedMatch);
    assert.ok(position(movedMatch,AID).every(row=>row.date!=='2026-11-24'));record('editing match date and kickoff reconciles affected saved workouts');

    await importData(page,fixture({timeOnly:true}));const beforeTime=await stored(page);await calendar(page,'2026-11-21');await action(page,'matchEdit').click();
    await page.locator('#fixture-time').fill('18:00');await action(page,'fixtureSave').click();const afterTime=await stored(page);
    assert.equal(afterTime.settings.matchFixtures['2026-11-21'].time,'18:00');movedOrHeld(beforeTime,afterTime,AID);preserved(beforeTime,afterTime);
    record('kickoff-only change respects recovery hours after the previous match');

    await importData(page,fixture({partial:true}));const beforePartial=await stored(page);await season(page);await team(page,allDays);const afterPartial=await stored(page);
    assert.deepEqual(position(afterPartial,AID),position(beforePartial,AID));assert.equal(pending(afterPartial,AID),undefined);preserved(beforePartial,afterPartial);
    record('partially performed protocol is locked while other workouts can be rescheduled');

    await importData(page,fixture());await season(page);const second=await context.newPage();second.on('pageerror',e=>errors.push(e.message));second.setDefaultTimeout(7000);
    await second.clock.setFixedTime(fixed);await second.goto(host.url,{waitUntil:'domcontentloaded'});await season(second);await team(second,['2026-11-24']);
    const otherWeek=await stored(second);await action(page,'seasonPreview').click();assert.deepEqual(await stored(page),otherWeek);
    assert.match(await page.locator('.toast').innerText(),/promijen|ponovno/i);record('stale team form cannot overwrite the other tab or its derived calendar');
    await second.close();

    await importData(page,fixture());await calendar(page,'2026-11-29');await action(page,'matchEdit').click();
    const editor=await context.newPage();editor.on('pageerror',e=>errors.push(e.message));editor.setDefaultTimeout(7000);await editor.clock.setFixedTime(fixed);await editor.goto(host.url,{waitUntil:'domcontentloaded'});
    await calendar(editor,'2026-11-29');await action(editor,'matchEdit').click();await editor.locator('#fixture-time').fill('10:00');await action(editor,'fixtureSave').click();
    const otherFixture=await stored(editor);await page.locator('#fixture-time').fill('15:00');await action(page,'fixtureSave').click();
    assert.deepEqual(await stored(page),otherFixture);assert.match(await page.locator('.toast').innerText(),/promijen|ponovno/i);await editor.close();
    record('stale fixture form cannot overwrite another tab kickoff or scheduling');

    await importData(page,fixture());const beforeLegacy=await stored(page);await calendar(page,'2026-11-24');await action(page,'monthAdd').click();
    await page.locator('[data-a="monthMatch"][data-on="1"]').click();const afterLegacy=await stored(page);movedOrHeld(beforeLegacy,afterLegacy,AID);preserved(beforeLegacy,afterLegacy);
    await action(page,'monthUndo').click();const undone=await stored(page);assert.deepEqual(undone.settings.matchDates,beforeLegacy.settings.matchDates);
    for(const id of [AID,BID]){assert.equal(position(undone,id).length,1);assert.equal(pending(undone,id),undefined);}
    preserved(beforeLegacy,undone);record('legacy calendar match add and undo also reconcile without duplicates');

    await importData(page,fixture());await season(page);await page.locator('[data-a="openPr"][data-id="'+AID+'"]').click();await action(page,'startPr').click();
    const starting=page.locator('#starting-load-form');if(await starting.count()){for(const input of await starting.locator('input').all())await input.fill('10');await starting.locator('button[type="submit"]').click();}
    await page.locator('.workout-cinema').waitFor();const liveBefore=await stored(page);
    const planner=await context.newPage();planner.on('pageerror',e=>errors.push(e.message));planner.setDefaultTimeout(7000);await planner.clock.setFixedTime(fixed);await planner.goto(host.url,{waitUntil:'domcontentloaded'});
    // The calendar helper closes only the resumable-workout offer through Escape.
    await calendar(planner,'2026-11-29');await action(planner,'matchEdit').click();await planner.locator('#fixture-date').fill('2026-11-24');await action(planner,'fixtureSave').click();
    const liveAfter=await stored(planner);assert.deepEqual(position(liveAfter,AID),position(liveBefore,AID));assert.equal(pending(liveAfter,AID),undefined);
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('mt.play')).ref.id),AID);
    await planner.close();await openQuit(page);await action(page,'quitDiscard').click();
    record('live or resumable workout is never moved by another tab scheduling changes');

    await importData(page,unscheduledFixture());const beforeDraft=await stored(page);await season(page);await team(page,[]);
    await action(page,'seasonApply').waitFor();const beforeDraftSettings=await settings(page);await refuseSettings(page,true);await action(page,'seasonApply').click();
    const draft=await stored(page);assert.deepEqual(draft.settings,beforeDraftSettings);
    for(const id of [AID,BID]){assert.ok(draft.data.protocols[id]?.seasonDraft);assert.equal(position(draft,id).length,0);assert.equal(draft.settings.seasonLinked?.[id],undefined);}
    await refuseSettings(page,false);await season(page);await team(page,[]);await action(page,'seasonApply').click();
    const linked=await stored(page);
    for(const id of [AID,BID]){assert.deepEqual(linked.data.protocols[id],draft.data.protocols[id]);assert.equal(position(linked,id).length,1);assert.equal(linked.settings.seasonLinked[id],true);}
    assert.deepEqual(linked.data.log,beforeDraft.data.log);assert.deepEqual(position(linked,OWN),position(beforeDraft,OWN));
    record('saved protocol drafts survive a refused calendar write and reload, then link once with their original IDs');

    const orphan=unscheduledFixture();orphan.settings=JSON.parse(JSON.stringify(draft.settings));
    for(const id of [AID,BID])orphan.protocols[id]=JSON.parse(JSON.stringify(draft.data.protocols[id]));
    await importData(page,orphan);await calendar(page,'2026-11-24');await action(page,'monthAdd').click();
    await page.locator('[data-a="monthPick"][data-id="'+AID+'"]').click();
    assert.equal((await settings(page)).seasonLinked[AID],true,'manual scheduling claims an orphan draft');
    await page.locator('[data-a="monthMenu"][data-id="'+AID+'"]').click();await page.locator('[data-a="monthSkip"][data-id="'+AID+'"]').click();
    await season(page);await team(page,[]);await action(page,'seasonApply').click();const orphanRemoved=await stored(page);
    assert.equal(position(orphanRemoved,AID).length,0);assert.equal(pending(orphanRemoved,AID),undefined);assert.equal(orphanRemoved.settings.seasonLinked[AID],true);
    assert.equal(position(orphanRemoved,BID).length,1);assert.deepEqual(orphanRemoved.data.protocols[AID],draft.data.protocols[AID]);
    assert.deepEqual(orphanRemoved.data.log,draft.data.log);assert.deepEqual(position(orphanRemoved,OWN),position(draft,OWN));
    record('a manually scheduled then removed orphan draft is not regenerated by the next weekly preview');

    const fresh=unscheduledFixture();fresh.settings.matchDay=6;fresh.settings.matchDates={'2027-01-12':1,'2026-12-06':0};
    fresh.settings.matchFixtures={};fresh.settings.matchScheduleImports={};
    await importData(page,fresh);const beforeSetup=await stored(page);
    await page.goto(host.url+'?plan=sezona&setup=1',{waitUntil:'domcontentloaded'});await page.locator('.view.season').waitFor();
    const setUp=await stored(page);assert.equal(setUp.settings.seasonSetupVersion,1);assert.equal(setUp.settings.matchDay,-1);
    for(const id of ['season-ready-a','season-ready-b','season-ready-c']){
      const p=setUp.data.protocols[id];assert.ok(p?.items.length);assert.deepEqual(p.days,[]);
      assert.ok(p.items.every(it=>setUp.data.exercises[it.exId]),'ready workout uses available exercises');
      assert.equal(position(setUp,id).length,0,'unknown team week must not invent a date');
    }
    assert.deepEqual(setUp.settings.planDates,beforeSetup.settings.planDates);assert.deepEqual(setUp.data.log,beforeSetup.data.log);
    for(const [id,p] of Object.entries(beforeSetup.data.protocols))assert.deepEqual(setUp.data.protocols[id],p);
    assert.equal(setUp.settings.matchDates['2027-01-12'],1);assert.equal(setUp.settings.matchDates['2026-12-06'],0);
    assert.equal(setUp.settings.matchFixtures['2026-11-21'].time,'13:30');assert.equal(setUp.settings.matchFixtures['2026-11-29'].time,'11:30');
    await page.locator('[data-a="openPr"][data-id="season-ready-a"]').click();await action(page,'workoutProtocolOptions').click();await action(page,'editPr').click();
    await page.locator('#p-name').fill('Moj uređeni gotovi A');await page.locator('.topbar [data-a="savePr"]').click();await action(page,'startPr').waitFor();
    const readyEdited=(await data(page)).protocols['season-ready-a'];
    await page.goto(host.url,{waitUntil:'domcontentloaded'});await calendar(page,'2026-11-21');await action(page,'matchEdit').click();
    await page.locator('#fixture-time').fill('14:15');await action(page,'fixtureSave').click();const customized=await stored(page);
    await page.goto(host.url+'?plan=sezona&setup=1',{waitUntil:'domcontentloaded'});await page.locator('.view.season').waitFor();
    assert.deepEqual(await stored(page),customized);assert.deepEqual((await data(page)).protocols['season-ready-a'],readyEdited);
    await page.goto(host.url,{waitUntil:'domcontentloaded'});await calendar(page,'2026-11-22');assert.equal(await action(page,'matchEdit').count(),0);
    await season(page);await team(page,[]);const setupScheduled=await stored(page);
    assert.equal(await action(page,'seasonApply').count(),0,'setup saves the confirmed week without a second apply step');
    for(const id of [AID,BID]){assert.ok(setupScheduled.data.protocols[id]?.items.length);assert.equal(position(setupScheduled,id).length,1);}
    await action(page,'seasonPreview').click();assert.deepEqual(await stored(page),setupScheduled);
    assert.deepEqual(setupScheduled.data.protocols['season-ready-a'],readyEdited);
    record('authorized setup creates real ready workouts, removes weekly Sunday recurrence, preserves edits and schedules a confirmed week once');

    assert.deepEqual(errors,[]);await context.close();
  }finally{if(browser)await browser.close();await host.close();fs.writeFileSync(path.join(artifacts,'season-replan-'+engine+'-audit.json'),JSON.stringify(records,null,2));}
}
run().catch(error=>{console.error(error);process.exitCode=1;});
