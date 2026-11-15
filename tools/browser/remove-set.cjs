'use strict';

// Ukloni seriju on the exercise page: it removes only the last set, never the last remaining one, never a done or
// started set in a live training, keeps every other typed value and an unknown weight unknown. Two equal buttons in
// one row on his phone (393 × 852, 34 px safe area) and at 375 × 812. Disposable browser data only.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {artifacts,engine,fixture:baseFixture,launch,serve,openJournal,closeJournal,openQuit,pressCinemaMain}=require('./runtime.cjs');
const id='remove-set-audit',unknownId='remove-set-unknown',shortId='remove-set-short';
const a=(p,name)=>p.locator('[data-a="'+name+'"]');
const detail=p=>p.locator('.workout-exercise-page');
const add=p=>detail(p).locator('[data-a="workoutAddSet"]');
const remove=p=>detail(p).locator('[data-a="workoutRemoveSet"]');
const rows=p=>detail(p).locator('.workout-set-row');
const row=(p,set,key)=>detail(p).locator('.workout-set-row[data-set="'+set+'"] [data-field="'+key+'"]');
const values=(p,key)=>detail(p).locator('[data-field="'+key+'"]').evaluateAll(ns=>ns.map(n=>n.value));
const store=p=>p.evaluate(()=>JSON.parse(localStorage.getItem('mt.data.v1')));
const player=p=>p.evaluate(()=>JSON.parse(localStorage.getItem('mt.play')));
const focused=p=>p.evaluate(()=>document.activeElement?.dataset?.a||'');
const clone=x=>JSON.parse(JSON.stringify(x));
const results=[];

function fixture(){
  const d=baseFixture();d.log=[];d.field={};d.settings.sound=false;
  d.settings.planDates={};d.settings.matchDates={};d.settings.matchDay=-1;
  const items=[
    {exId:'hip-thrust',measure:'sets',sets:3,reps:12,repsList:[12,10,8],kg:50,kgList:[50,55,60],rest:60,sides:false,section:'Snaga'},
    {exId:'bb-row',measure:'sets',sets:2,reps:8,kg:35,rest:0,sides:false,section:'Snaga',ss:'pair-remove'},
    {exId:'goblet-squat',measure:'sets',sets:2,reps:10,kg:20,rest:60,sides:false,section:'Snaga',ss:'pair-remove'}
  ];
  d.protocols={
    [id]:{id,name:'Ukloni seriju',tag:'Teretana',days:[],items},
    [unknownId]:{id:unknownId,name:'Nepoznata kilaža',days:[],items:[{...clone(items[0]),kg:0,kgList:[50,55,null]}]},
    // kg list shorter than the sets: only the preview's own preparation keeps sets 3 and 4 unknown
    [shortId]:{id:shortId,name:'Kratka kilaža',days:[],items:[{...clone(items[0]),sets:4,repsList:[12,10,8,8],kg:0,kgList:[50,55]}]}
  };
  return d;
}
async function home(p){await p.reload({waitUntil:'domcontentloaded'});await p.getByRole('heading',{name:'Bok, Tomislav',exact:true}).waitFor();}
async function openProtocol(p,key=id){
  await home(p);await p.getByRole('button',{name:'Moj pregled',exact:true}).click();await a(p,'dashboardProtocols').first().click();
  await p.locator('[data-a="openPr"][data-id="'+key+'"]').first().click();await p.locator('.workout-overview').waitFor();
}
async function exercise(p,index){
  const live=await p.locator('.workout-cinema').count();if(live)await openJournal(p,true);
  await p.locator((live?'.cinema-journal .cj-open':'')+'[data-a="workoutExercise"][data-j="'+index+'"]').first().click();
  await detail(p).waitFor();
}
async function closeExercise(p){await p.keyboard.press('Escape');await detail(p).waitFor({state:'hidden'});await closeJournal(p);}
async function edit(p,set,key,value){await row(p,set,key).fill(String(value));await row(p,set,key).press('Tab');}
async function shot(p,name,width){await p.screenshot({path:path.join(artifacts,'remove-set-'+engine+'-'+name+'-'+width+'.png')});}
async function untouched(p,before){const d=await store(p);assert.deepEqual(d.protocols,before.protocols);assert.deepEqual(d.exercises,before.exercises);assert.deepEqual(d.log,before.log);}
// WCAG 2.5.3: the spoken name starts with the visible text, so "Dodirni Ukloni seriju" finds it; the number says which
async function named(p,n){
  const text=await remove(p).innerText(),name=await remove(p).getAttribute('aria-label');
  assert.equal(name,'Ukloni seriju '+n+' (zadnju)');assert.ok(name.startsWith(text),'the name starts with the visible text: '+name);
  assert.equal(await p.getByRole('button',{name:'Ukloni seriju '+n+' (zadnju)',exact:true}).count(),1,'the accessible name says which set');
}
async function announced(p,text){await p.waitForFunction(t=>document.getElementById('breath-live')?.textContent===t,text);}

// the two buttons: one row, equal, ≥ 44 px, ≥ 13 px text, inside the gutter, clear of the sticky Start bar; no
// horizontal overflow anywhere on the page
async function layout(p,width,label){
  await detail(p).evaluate(node=>{node.scrollTop=node.scrollHeight;});
  const m=await detail(p).evaluate(node=>{
    const box=el=>{const r=el.getBoundingClientRect(),css=getComputedStyle(el);return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom,font:parseFloat(css.fontSize),color:css.color,border:css.borderTopColor,bg:css.backgroundColor};};
    const addEl=node.querySelector('[data-a="workoutAddSet"]'),removeEl=node.querySelector('[data-a="workoutRemoveSet"]');
    const table=node.querySelector('.workout-set-table'),footer=node.querySelector(':scope > .workout-footer');
    const overflow=[...node.querySelectorAll('*')].filter(el=>el.getBoundingClientRect().right>innerWidth+.5&&getComputedStyle(el).position!=='fixed').map(el=>el.className||el.tagName).slice(0,5);
    return {add:box(addEl),remove:box(removeEl),table:box(table),footer:box(footer),sameParent:addEl.parentElement===removeEl.parentElement,
      removeAfterAdd:!!(addEl.compareDocumentPosition(removeEl)&Node.DOCUMENT_POSITION_FOLLOWING),
      pageScroll:document.documentElement.scrollWidth-document.documentElement.clientWidth,detailScroll:node.scrollWidth-node.clientWidth,overflow,
      oneLine:[addEl,removeEl].every(el=>el.getBoundingClientRect().height<=48)};
  });
  assert.ok(m.sameParent&&m.removeAfterAdd,label+': Ukloni seriju follows Dodaj seriju in the same row');
  assert.ok(Math.abs(m.add.y-m.remove.y)<=.5&&Math.abs(m.add.h-m.remove.h)<=.5,label+': one row');
  assert.ok(Math.abs(m.add.w-m.remove.w)<=1,label+': two equal buttons: '+m.add.w+' / '+m.remove.w);
  assert.ok(m.add.h>=44&&m.remove.h>=44&&m.remove.w>=44,label+': taps of at least 44 px');
  assert.ok(m.add.font>=13&&m.remove.font>=13,label+': text of at least 13 px');
  assert.ok(m.oneLine,label+': each label stays on one line');
  assert.equal(m.remove.color,m.add.color,label+': the same quiet colour, no danger red');
  assert.equal(m.remove.border,m.add.border,label+': the same border');
  assert.equal(m.remove.bg,m.add.bg,label+': the same background');
  assert.ok(Math.abs(m.add.x-m.table.x)<=1&&Math.abs(m.remove.right-m.table.right)<=1,label+': the row spans the table');
  assert.ok(m.remove.right<=width-16+.5&&m.add.x>=16-.5,label+': inside the 16 px gutter');
  assert.ok(m.remove.bottom<=m.footer.y+.5,label+': clear of the sticky Start bar');
  assert.equal(m.pageScroll,0,label+': no horizontal page scroll');
  assert.equal(m.detailScroll,0,label+': no horizontal scroll in the exercise page');
  assert.deepEqual(m.overflow,[],label+': nothing reaches past the right edge');
  return {addWidth:m.add.w,removeWidth:m.remove.w,height:m.remove.h,font:m.remove.font};
}

async function preview(p,width){
  await openProtocol(p);const before=await store(p);
  await exercise(p,0);assert.equal(await rows(p).count(),3);
  assert.equal(await remove(p).innerText(),'Ukloni seriju');
  await named(p,3);
  assert.equal(await remove(p).isEnabled(),true);
  const threeSets=await layout(p,width,width+'px three sets');await shot(p,'three-sets',width);

  // add two, type into the rows, remove one: the right count and every other value unchanged
  await edit(p,1,'reps',11);await edit(p,2,'kg',57);
  await add(p).click();await add(p).click();assert.equal(await rows(p).count(),5);
  await named(p,5);
  // a direct tap from a focused field commits the field first, like Dodaj seriju
  await row(p,4,'kg').fill('70');await remove(p).click();
  assert.equal(await rows(p).count(),4);
  assert.deepEqual(await values(p,'reps'),['11','10','8','8']);
  assert.deepEqual(await values(p,'kg'),['50','57','60','70']);
  await named(p,4);
  assert.equal(await focused(p),'workoutRemoveSet','the focus stays on Ukloni seriju');
  await announced(p,'Serija 5 uklonjena');
  await untouched(p,before);assert.equal(await player(p),null,'a preview edit starts nothing');

  // an invalid typed value blocks the removal, as it blocks Dodaj seriju
  await row(p,2,'reps').fill('0');await remove(p).click();
  assert.equal(await rows(p).count(),4,'invalid input cannot remove a row');
  await edit(p,2,'reps',10);

  // a blank or invalid value in the row being removed does not block its own removal: that row goes away
  const blank='Upiši broj ponavljanja ili sekundi.',note=async()=>(await detail(p).innerText()).includes(blank);
  await row(p,4,'reps').fill('');await remove(p).click();
  assert.equal(await rows(p).count(),3,'a blank field in the removed row does not block it');
  assert.equal(await note(p),false,'no field error for the removed row');
  assert.notEqual(await p.evaluate(()=>document.querySelector('.toast')?.textContent||''),blank,'no error toast for the removed row');
  assert.deepEqual(await values(p,'reps'),['11','10','8']);assert.deepEqual(await values(p,'kg'),['50','57','60']);
  // committed first (Tab): the error it raised is about the row that goes, so it goes with it
  await edit(p,3,'reps','');assert.equal(await row(p,3,'reps').getAttribute('aria-invalid'),'true');
  await remove(p).click();assert.equal(await rows(p).count(),2);
  assert.equal(await note(p),false,'the removed row\'s field error does not stay on the page');
  assert.deepEqual(await values(p,'reps'),['11','10']);

  // down to one: disabled, the focus moves to Dodaj seriju
  await remove(p).click();assert.equal(await rows(p).count(),1);
  assert.equal(await remove(p).isDisabled(),true,'the last remaining set cannot be removed');
  await named(p,1);
  assert.equal(await focused(p),'workoutAddSet','with Ukloni disabled the focus moves to Dodaj seriju');
  assert.deepEqual(await values(p,'reps'),['11']);assert.deepEqual(await values(p,'kg'),['50']);
  const oneSet=await layout(p,width,width+'px one set');await shot(p,'one-set',width);
  // the removed row's typed 70 does not come back when sets are added again
  for(let n=0;n<3;n++)await add(p).click();
  assert.deepEqual(await values(p,'kg'),['50','50','50','50']);assert.deepEqual(await values(p,'reps'),['11','11','11','11']);
  await untouched(p,before);

  // a superset member: removing from one leaves its partner alone (the same rule as Dodaj seriju)
  await closeExercise(p);await exercise(p,1);assert.equal(await rows(p).count(),2);
  await remove(p).click();assert.equal(await rows(p).count(),1);assert.equal(await remove(p).isDisabled(),true);
  await closeExercise(p);await exercise(p,2);assert.equal(await rows(p).count(),2,'the partner keeps its sets');
  await closeExercise(p);await untouched(p,before);
  return {threeSets,oneSet};
}

async function unknownWeight(p){
  await openProtocol(p,unknownId);const before=await store(p);await exercise(p,0);
  assert.deepEqual(await values(p,'kg'),['50','55','']);
  await add(p).click();await remove(p).click();assert.equal(await rows(p).count(),3);
  assert.deepEqual(await values(p,'kg'),['50','55',''],'an unknown starting weight stays unknown after a remove');
  await remove(p).click();assert.deepEqual(await values(p,'kg'),['50','55']);
  await untouched(p,before);
  // the remove comes first here: unknown sets 3 and 4 must not turn into a known 0 kg
  await closeExercise(p);await openProtocol(p,shortId);const short=await store(p);await exercise(p,0);
  assert.deepEqual(await values(p,'kg'),['50','55','','']);
  await remove(p).click();assert.equal(await rows(p).count(),3);
  assert.deepEqual(await values(p,'kg'),['50','55',''],'an unknown starting weight stays unknown after the first remove');
  assert.deepEqual(await values(p,'reps'),['12','10','8']);
  await untouched(p,short);
}

async function live(p,width){
  await openProtocol(p);const before=await store(p);await exercise(p,0);
  await detail(p).locator('[data-a="workoutStart"]').click();await p.locator('.workout-cinema').waitFor();
  for(let n=0;n<3;n++){const s=await player(p);if(s.liveSchedule[s.i].kind==='manual')break;await pressCinemaMain(p);}   // past the ready and prep steps
  const current=await player(p);assert.equal(current.liveSchedule[current.i].kind,'manual');assert.equal(current.liveSchedule[current.i].g,0);
  await pressCinemaMain(p);assert.equal(Object.keys((await player(p)).doneSteps).length,1);
  const done=()=>detail(p).locator('.workout-set-row[data-state="done"]').count();

  // set 1 is done: an undone extra set can go, typed values of the others stay
  await exercise(p,0);assert.equal(await rows(p).count(),3);assert.equal(await done(),1);
  assert.equal(await remove(p).isEnabled(),true);
  await edit(p,3,'reps',9);await add(p).click();assert.equal(await rows(p).count(),4);
  await remove(p).click();assert.equal(await rows(p).count(),3);
  assert.equal(await row(p,3,'reps').inputValue(),'9');assert.equal(await row(p,1,'kg').inputValue(),'50');
  let state=await player(p);assert.equal(state.items[0].sets,3);assert.equal(Object.keys(state.doneSteps).length,1,'the done set stays done');
  await announced(p,'Serija 4 uklonjena');
  await layout(p,width,width+'px live training, three sets');
  // down to two: the done set and one still to do; removing that one would close the exercise for good
  await remove(p).click();assert.equal(await rows(p).count(),2);
  assert.equal(await remove(p).isDisabled(),true,'one set still to do stays');
  assert.notEqual(await detail(p).locator('.workout-set-row').last().getAttribute('data-state'),'done');
  assert.equal(await focused(p),'workoutAddSet');
  await add(p).click();assert.equal(await rows(p).count(),3,'Dodaj seriju brings it back');
  await closeExercise(p);

  // sets 1 and 2 done: set 3 is the only one left to do, so it stays; an extra fourth can still go
  for(let n=0;n<6;n++){if(Object.keys((await player(p)).doneSteps).length>=2)break;await pressCinemaMain(p);}
  state=await player(p);assert.equal(Object.keys(state.doneSteps).length,2);
  await exercise(p,0);assert.equal(await rows(p).count(),3);assert.equal(await done(),2);
  assert.equal(await remove(p).isDisabled(),true,'the last set still to do stays');
  assert.equal(await add(p).isEnabled(),true);
  await add(p).click();assert.equal(await remove(p).isEnabled(),true);await remove(p).click();
  assert.equal(await rows(p).count(),3);assert.equal(await remove(p).isDisabled(),true);
  state=await player(p);assert.equal(state.items[0].sets,3);assert.equal(Object.keys(state.doneSteps).length,2,'both done sets stay done');
  await layout(p,width,width+'px live training');await shot(p,'live',width);

  // every hip-thrust set done: the last set is done, nothing can be removed (or added)
  await closeExercise(p);
  for(let n=0;n<8;n++){const s=await player(p);if(s.liveSchedule[s.i]?.g!==0)break;await pressCinemaMain(p);}
  await exercise(p,0);assert.equal(await done(),3);
  assert.equal(await detail(p).locator('.workout-set-row').last().getAttribute('data-state'),'done');
  assert.equal(await remove(p).isDisabled(),true,'a done set cannot be removed');
  assert.equal(await add(p).isDisabled(),true);
  await closeExercise(p);await openQuit(p);await a(p,'quitDiscard').click();await untouched(p,before);assert.equal(await player(p),null);
  return {doneSetsKept:true,lastOpenSetKept:true};
}

async function run(p,width){
  await a(p,'dataSheet').click();await p.locator('#importFile').setInputFiles({name:'remove-set-synthetic.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture()))});
  await a(p,'restoreApply').click();await a(p,'restoreApply').waitFor({state:'hidden'});
  const page=await preview(p,width);await unknownWeight(p);const training=await live(p,width);
  // the library exercise page has the same pair
  await home(p);await p.getByRole('button',{name:'Knjižnica vježbi',exact:true}).click();await p.locator('#libq').fill('hip thrust');
  await p.locator('[data-a="openEx"][data-id="hip-thrust"]').first().click();await detail(p).waitFor();
  const n=await rows(p).count();await add(p).click();await remove(p).click();assert.equal(await rows(p).count(),n);
  results.push({width,...page,training,library:true});
}

(async()=>{
  const host=await serve(),browser=await launch();
  try{for(const [width,height] of [[393,852],[375,812]]){
    const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:1,
      serviceWorkers:'block',locale:'hr-HR',timezoneId:'Europe/Zagreb',reducedMotion:'reduce'});
    // his iPhone: a 34 px bottom safe area
    await context.route(/\.css(\?.*)?$/,async route=>{
      const response=await route.fetch();const body=(await response.text()).replace(/env\(safe-area-inset-bottom(?:,\s*0px)?\)/g,'34px');
      await route.fulfill({response,body});
    });
    const p=await context.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(8000);
    try{await p.clock.setFixedTime(new Date('2026-11-06T10:00:00+01:00'));await p.goto(host.url,{waitUntil:'domcontentloaded'});
      await p.getByRole('heading',{name:'Bok, Tomislav',exact:true}).waitFor();await run(p,width);assert.deepEqual(errors,[]);
    }catch(error){await shot(p,'failure',width).catch(()=>{});console.error((await p.locator('.view,.sheet').allInnerTexts()).join('\n').slice(0,1800));throw error;}
    finally{await context.close();}
  }
  const report={engine,passed:true,results,artifacts};fs.writeFileSync(path.join(artifacts,'remove-set-'+engine+'-report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
  }finally{await browser.close();await host.close();}
})().catch(error=>{console.error(error.stack);process.exitCode=1;});
