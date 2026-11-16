'use strict';
// Synthetic storage and an isolated browser profile; no personal device data is opened.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { artifacts, engine, fixture:baseFixture, launch, serve, openQuit } = require('./runtime.cjs');
const MatchSchedule = require('../../match-schedule.js');
const fixed = new Date('2026-11-17T12:00:00+01:00');
const action = (page, name) => page.locator('[data-a="'+name+'"]');
const records = [];
const record = (name, detail={}) => { records.push({name,...detail}); console.log(name,JSON.stringify(detail)); };

function fixture() {
  const data = baseFixture();
  for (const protocol of Object.values(data.protocols)) protocol.days = [];
  for (const field of Object.values(data.field)) field.days = [];
  const own = Object.keys(data.protocols)[0];
  data.settings = {sound:false,vibration:false,matchDay:6,matchDates:{'2027-01-12':1,'2026-12-06':0},
    planDates:{'2026-11-18':[{kind:'protocol',id:own,to:'2026-11-18',extra:true}]},
    morningChecks:{'2026-11-17':{date:'2026-11-17',energy:4,legs:2,pain:0}}};
  // The latest item records two good sets but planned three. Treating only its
  // recorded rows as a full exposure would incorrectly raise A from 7 to 8 reps.
  data.log.unshift({historyId:'season-partial-exposure',kind:'protocol',refId:'history-partial-bench',name:'Synthetic incomplete strength',
    at:new Date('2026-11-16T18:00:00+01:00').getTime(),secs:600,srpe:5,items:[{
      exId:'bench-press',section:'Snaga',measure:'sets',sets:3,setsDone:2,done:false,reps:7,repsList:[7,7],
      kg:20,kgList:[20,20],rirList:[3,3],sides:false,sideCounts:[1,1],setNumbers:[1,2],rest:90
    }]});
  return data;
}
async function home(page) {
  await page.reload({waitUntil:'domcontentloaded'});
  await page.getByRole('heading',{name:'Bok, Tomislav',exact:true}).waitFor();
}
async function importData(page,data) {
  await home(page); await action(page,'dataSheet').click();
  await page.locator('#importFile').setInputFiles({name:'season-synthetic.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
  await action(page,'restoreApply').click(); await action(page,'restoreApply').waitFor({state:'hidden'});
}
async function calendar(page,date) {
  await home(page);
  await page.getByRole('button',{name:'Moj pregled',exact:true}).click();
  await action(page,'dashboardCalendar').click();
  if (date) await page.locator('[data-a="monthDate"][data-date="'+date+'"]').click();
}
async function season(page) { await calendar(page); await action(page,'seasonOpen').click(); await page.locator('.view.season').waitFor(); }
async function settings(page) { return page.evaluate(()=>JSON.parse(localStorage.getItem('mt.settings'))); }
async function data(page) { return page.evaluate(()=>JSON.parse(localStorage.getItem('mt.data.v1'))); }
async function backup(page) {
  await home(page); await action(page,'dataSheet').click();
  const [download] = await Promise.all([page.waitForEvent('download'),page.getByRole('dialog').locator('[data-a="exportData"]').click()]);
  const file = path.join(artifacts,'season-'+engine+'-backup.json'); await download.saveAs(file);
  return JSON.parse(fs.readFileSync(file,'utf8'));
}
async function refuseSettings(page,on) {
  await page.evaluate(on=>{
    if (!window.seasonOriginalSetItem) window.seasonOriginalSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = on ? function(key,value) {
      if (key === 'mt.settings') throw new DOMException('Synthetic full storage','QuotaExceededError');
      return window.seasonOriginalSetItem.call(this,key,value);
    } : window.seasonOriginalSetItem;
  },on);
}
async function layout(page,width) {
  await page.setViewportSize({width,height:850});
  const dimensions = await page.locator('.view').evaluate(node=>({width:innerWidth,document:document.documentElement.scrollWidth,content:node.scrollWidth,available:node.clientWidth}));
  assert.ok(dimensions.document <= width+1 && dimensions.content <= dimensions.available+1,JSON.stringify(dimensions));
  record('season layout '+width,dimensions);
}

async function run() {
  const host = await serve(); let browser;
  try {
    browser = await launch();
    const context = await browser.newContext({viewport:{width:375,height:850},hasTouch:true,isMobile:true,locale:'hr-HR',timezoneId:'Europe/Zagreb',reducedMotion:'reduce',serviceWorkers:'block',acceptDownloads:true});
    await context.addInitScript(()=>Object.defineProperty(navigator,'canShare',{configurable:true,value:()=>false}));
    const page = await context.newPage(), errors=[];
    page.on('pageerror',error=>errors.push(error.message)); page.setDefaultTimeout(7000);
    await page.clock.setFixedTime(fixed); await page.goto(host.url,{waitUntil:'domcontentloaded'});
    const original = fixture(); await importData(page,original);
    const beforeData = await data(page), beforeSettings = await settings(page);
    await season(page);
    assert.equal((await settings(page)).matchScheduleImports,undefined);
    assert.match(await page.locator('.season').innerText(),/13:30/);
    assert.match(await page.locator('.season').innerText(),/11:30/);
    await layout(page,375); await layout(page,320); await layout(page,430); await layout(page,375);

    await refuseSettings(page,true);
    await action(page,'seasonFixtures').click();
    assert.deepEqual(await settings(page),beforeSettings);
    await refuseSettings(page,false);
    await action(page,'seasonFixtures').click();
    let current = await settings(page);
    assert.equal(current.matchDay,-1);
    assert.equal(current.matchDates['2026-11-21'],1); assert.equal(current.matchDates['2026-11-29'],1);
    assert.equal(current.matchDates['2027-01-12'],1); assert.equal(current.matchDates['2026-12-06'],0);
    assert.equal(current.matchFixtures['2026-11-21'].time,'13:30');
    assert.equal(current.matchFixtures['2026-11-29'].time,'11:30');
    assert.equal(current.matchScheduleImports[MatchSchedule.GAJ_2627.id],1);
    assert.deepEqual(current.planDates,beforeSettings.planDates);
    assert.deepEqual(current.morningChecks,beforeSettings.morningChecks);
    assert.deepEqual((await data(page)).log,beforeData.log);
    record('fixture import preserves personal synthetic data and handles refused storage');

    await calendar(page,'2026-11-21');
    assert.match(await page.locator('.mc-agenda').innerText(),/13:30/);
    assert.match(await page.locator('.mc-agenda').innerText(),/Zagreb City/);
    await page.locator('[data-a="monthDate"][data-date="2026-11-22"]').click();
    assert.equal(await action(page,'matchEdit').count(),0);
    await page.locator('[data-a="monthDate"][data-date="2026-11-29"]').click();
    assert.match(await page.locator('.mc-agenda').innerText(),/11:30/);
    record('calendar shows verified kickoff and no invented Sunday fixture');

    const exported = await backup(page);
    assert.deepEqual(exported.settings.matchFixtures,current.matchFixtures);
    assert.deepEqual(exported.settings.matchScheduleImports,current.matchScheduleImports);
    await importData(page,exported); await calendar(page,'2026-11-21');
    assert.match(await page.locator('.mc-agenda').innerText(),/13:30/);
    await action(page,'matchEdit').click();
    await page.locator('.view input[type="time"]').fill('14:15');
    await action(page,'fixtureSave').click();
    await calendar(page,'2026-11-21');
    assert.match(await page.locator('.mc-agenda').innerText(),/14:15/);
    current = await settings(page);
    assert.equal(current.matchFixtures['2026-11-21'].time,'14:15');
    assert.equal(current.matchFixtures['2026-11-21'].source,undefined);
    assert.equal(current.matchFixtures['2026-11-21'].verifiedOn,undefined);
    record('backup and manual kickoff edit survive reload without stale verification');

    await page.locator('[data-a="monthMatch"][data-on="0"]').click();
    await season(page);
    assert.equal(await action(page,'seasonFixtures').count(),0);
    current = await settings(page);
    assert.notEqual(current.matchDates['2026-11-21'],1);
    assert.equal(current.matchDates['2026-11-29'],1);
    assert.deepEqual(MatchSchedule.install(current,MatchSchedule.GAJ_2627,'2026-11-17'),current);
    record('manual removal remains removed after reopening imported schedule');

    await action(page,'seasonWeek').filter({hasText:'›'}).click();
    await action(page,'seasonPreview').click();
    assert.equal(await action(page,'seasonApply').count(),0);
    await page.locator('#season-confirmed').check();
    // The complete empty synthetic team week deliberately leaves valid A/B windows.
    assert.equal(await page.locator('#season-recovered').isChecked(),false);
    await page.locator('#season-recovered').check();
    await action(page,'seasonPreview').click();
    await action(page,'seasonApply').waitFor();
    const beforePlanData = await data(page), beforePlanSettings = await settings(page);
    await refuseSettings(page,true);
    await action(page,'seasonApply').click();
    assert.deepEqual((await settings(page)).planDates,beforePlanSettings.planDates);
    const retainedDrafts = await data(page);
    for (const [id,protocol] of Object.entries(beforePlanData.protocols)) assert.deepEqual(retainedDrafts.protocols[id],protocol);
    assert.deepEqual(retainedDrafts.log,beforePlanData.log);
    assert.match(await page.locator('.toast').innerText(),/kalendar nije spremljen/);
    await refuseSettings(page,false);
    await action(page,'seasonApply').click();
    await action(page,'seasonApply').waitFor({state:'hidden'});
    const plannedData = await data(page), plannedSettings = await settings(page);
    const ownIds = Object.keys(plannedData.protocols).filter(id=>id.startsWith('season-20261123-'));
    assert.equal(ownIds.length,2);
    for (const id of ownIds) assert.deepEqual(plannedData.protocols[id],retainedDrafts.protocols[id]);
    assert.deepEqual(plannedData.log,beforeData.log);
    assert.deepEqual(plannedSettings.planDates['2026-11-18'],beforeSettings.planDates['2026-11-18']);
    assert.equal(plannedSettings.teamWeeks['2026-11-23'].confirmed,true);
    for (const id of ownIds) {
      assert.ok(Object.entries(plannedSettings.planDates).some(([date,list])=>date>='2026-11-23' && date<='2026-11-29' && list.some(row=>row.id===id)));
      assert.ok(plannedData.protocols[id].items.length>0);
    }
    const noIncompleteProgress = plannedData.protocols[ownIds.find(id=>id.endsWith('-a'))].items.find(item=>item.exId==='bench-press');
    assert.equal(noIncompleteProgress.reps,6,'an incomplete latest workout must not raise planned repetitions even when recovery is confirmed');
    record('actual incomplete stored exposure prevents progression despite recovery confirmation');
    await action(page,'seasonPreview').click();
    assert.equal(await action(page,'seasonApply').count(),0);
    assert.deepEqual(Object.keys((await data(page)).protocols).sort(),Object.keys(plannedData.protocols).sort());
    assert.deepEqual((await settings(page)).planDates,plannedSettings.planDates);
    record('confirmed week installs protocols once and safely links retained drafts after a refused calendar write');

    await season(page); await action(page,'seasonWeek').filter({hasText:'›'}).click();
    const playerId = ownIds.find(id=>id.endsWith('-a'));
    await page.locator('[data-a="openPr"][data-id="'+playerId+'"]').click();
    await action(page,'workoutProtocolOptions').click();
    await action(page,'editPr').click();
    await page.locator('#p-name').fill('Moj uređeni sezonski A');
    await page.locator('.topbar [data-a="savePr"]').click();
    await action(page,'startPr').waitFor();
    const edited = (await data(page)).protocols[playerId];
    assert.equal(edited.name,'Moj uređeni sezonski A');
    for (const field of ['seasonWeek','seasonTime','seasonKey']) assert.equal(edited[field],plannedData.protocols[playerId][field]);
    await season(page); await action(page,'seasonWeek').filter({hasText:'›'}).click();
    assert.match(await page.locator('.season-plan-list').innerText(),/Moj uređeni sezonski A/);
    await action(page,'seasonPreview').click();
    assert.equal(await action(page,'seasonApply').count(),0);
    assert.deepEqual((await data(page)).protocols[playerId],edited);
    assert.deepEqual((await settings(page)).planDates,plannedSettings.planDates);
    assert.equal(Object.keys((await data(page)).protocols).filter(id=>id.startsWith('season-20261123-')).length,2);
    record('actual protocol editor preserves season metadata and repeated apply preserves user edits');
    await page.locator('[data-a="openPr"][data-id="'+playerId+'"]').click();
    await action(page,'startPr').click();
    const starting = page.locator('#starting-load-form');
    if (await starting.count()) {
      const inputs = starting.locator('input');
      for (let i=0;i<await inputs.count();i++) await inputs.nth(i).fill('10');
      await starting.locator('button[type="submit"]').click();
    }
    await page.locator('.workout-cinema').waitFor();
    // Current player introduces its gestures on the first start. Dismiss that
    // real UI before attempting menu controls beneath the modal overlay.
    const guide = page.locator('.sheet[data-kind="cinemaGuide"]');
    await guide.waitFor(); await action(page,'cinemaGuideDone').click(); await guide.waitFor({state:'hidden'});
    assert.equal((await settings(page)).playerGuideSeen,true);
    const active = await page.evaluate(()=>JSON.parse(localStorage.getItem('mt.play')));
    assert.equal(active.ref.id,playerId); assert.ok(active.items.length>0);
    await openQuit(page); await action(page,'quitDiscard').click();
    assert.deepEqual((await data(page)).log,beforeData.log);
    record('installed A protocol starts in player and discarded test run creates no history');

    const planBackup = await backup(page);
    await importData(page,planBackup); await season(page); await action(page,'seasonWeek').filter({hasText:'›'}).click();
    assert.equal(await page.locator('.season-plan-list [data-a="openPr"]').count(),2);
    assert.equal((await settings(page)).teamWeeks['2026-11-23'].confirmed,true);
    record('season protocols team week and exact calendar dates survive backup roundtrip');

    await page.getByText('Moja oprema za progresiju',{exact:true}).click();
    await page.locator('#season-bar-plate').selectOption('1.25');
    await page.locator('#season-db-step').selectOption('0.5');
    await page.locator('#season-db-max').fill('20');
    await action(page,'seasonEquipmentSave').click();
    await season(page);
    assert.equal(await page.locator('#season-bar-plate').inputValue(),'1.25');
    assert.equal(await page.locator('#season-db-step').inputValue(),'0.5');
    assert.equal(await page.locator('#season-db-max').inputValue(),'20');
    record('available equipment increments survive reload');

    await page.getByText('Potvrđena stanka bez utakmica',{exact:true}).click();
    await page.locator('#season-break-from').fill('2026-11-21');
    await page.locator('#season-break-to').fill('2026-12-01');
    await page.locator('#season-break-confirmed').check();
    await action(page,'seasonBreakSave').click();
    assert.equal((await settings(page)).seasonBreak,undefined);
    assert.match(await page.locator('.toast').innerText(),/već postoji utakmica/);
    await page.locator('#season-break-from').fill('2026-12-01');
    await page.locator('#season-break-to').fill('2026-12-31');
    await action(page,'seasonBreakSave').click();
    assert.deepEqual((await settings(page)).seasonBreak,{from:'2026-12-01',to:'2026-12-31',confirmed:true});
    for (let i=0;i<3;i++) await page.locator('[data-a="seasonWeek"][data-d="7"]').click();
    assert.equal(await page.locator('[data-season-day="2026-12-07"]').count(),1);
    assert.match(await page.locator('.season-pill').last().innerText(),/Prijelaz/);
    await page.locator('#season-confirmed').check(); await action(page,'seasonPreview').click();
    assert.match(await page.locator('.season-plan-list').first().innerText(),/prijelaz i oporavak/);
    await page.locator('[data-a="seasonWeek"][data-d="7"]').click();
    assert.equal(await page.locator('[data-season-day="2026-12-14"]').count(),1);
    await page.locator('#season-confirmed').check(); await action(page,'seasonPreview').click();
    assert.match(await page.locator('.season-plan-list').first().innerText(),/cijelo tijelo i mišićna masa · 60 min/);
    await action(page,'seasonApply').click(); await action(page,'seasonApply').waitFor({state:'hidden'});
    const development = await data(page), developmentSettings = await settings(page);
    const devIds = Object.keys(development.protocols).filter(id=>id.startsWith('season-20261214-'));
    assert.equal(devIds.length,2);
    const times = devIds.map(id=>{
      const protocol=development.protocols[id];
      const date=Object.entries(developmentSettings.planDates).find(([,rows])=>rows.some(row=>row.id===id))?.[0];
      assert.ok(date); return {start:new Date(date+'T'+protocol.seasonTime+':00+01:00').getTime(),key:protocol.seasonKey};
    }).sort((a,b)=>a.start-b.start);
    assert.ok(times[1].start-(times[0].start+(times[0].key==='B'?60:55)*60000)>=48*3600000);
    const b=development.protocols[devIds.find(id=>id.endsWith('-b'))];
    assert.ok(b.items.some(item=>item.exId==='split-cucanj')); assert.ok(b.items.some(item=>item.exId==='rdl'));
    record('confirmed break rejects match conflict then progresses from transition to two full-body sessions at least 48h apart');

    await page.screenshot({path:path.join(artifacts,'season-'+engine+'-375.png'),fullPage:true});
    const beforeDirect = await settings(page), beforeDirectData = await data(page);
    await page.goto(host.url+'?plan=sezona',{waitUntil:'domcontentloaded'});
    await page.getByRole('heading',{name:'Moj sezonski plan',exact:true}).waitFor();
    assert.deepEqual(await settings(page),beforeDirect);
    assert.deepEqual((await data(page)).log,beforeDirectData.log);
    record('direct season link opens the planner without installing or altering existing schedule');
    assert.deepEqual(errors,[]);
    await context.close();
  } finally {
    if (browser) await browser.close(); await host.close();
    fs.writeFileSync(path.join(artifacts,'season-'+engine+'-audit.json'),JSON.stringify(records,null,2));
  }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
