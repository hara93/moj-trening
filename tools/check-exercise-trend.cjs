'use strict';
// 1.26.0: what one exercise's history can truthfully show (exercise-trend.js): the metric per exercise type, the hero and a
// change that compares only comparable trainings, the tiles, the constant-kg case, one training per training, "Prvi trening".
const test=require('node:test'),assert=require('node:assert/strict');
const Trend=require('../exercise-trend.js'),History=require('../history-model.js');
const DAY=864e5,now=new Date('2026-11-14T18:30:00+01:00').getTime(),at=n=>new Date('2026-09-07T08:00:00+02:00').getTime()+n*7*DAY;
// the app's readers: recorded rows (HistoryModel), the load of an item (itemLoad's rules) and the Epley best set
const loadOf=x=>{const o={kg:0,reps:0,secs:0,m:0,hsr:0};for(const r of History.recordedRows(x)||[]){if(!r.sides)continue;if(x.measure==='time')o.secs+=(r.sec||0)*r.sides;else{o.reps+=(r.reps||0)*r.sides;o.kg+=(r.reps||0)*r.sides*(r.kg||0);}}if(x.runM)o.m=o.reps*x.runM;return o;};
const e1Of=x=>{let b=null;for(const r of History.recordedRows(x)||[])if(r.kg>0&&r.reps>0){const v=r.kg*(1+Math.min(r.reps,10)/30);if(!b||v>b.v)b={v};}return b;};
const lift=(n,kg,reps,extra={})=>({at:at(n),exId:'x',measure:'sets',sets:3,setsDone:3,done:true,sides:false,kg,reps,...extra});
const timed=(n,sec,kg,extra={})=>({at:at(n),exId:'x',measure:'time',sets:2,setsDone:2,done:true,sides:false,sec,kg,reps:10,...extra});
const sessions=(items,o={})=>Trend.sessions(items,{rowsOf:x=>History.recordedRows(x),loadOf,e1Of,...o});
// like the app's trendModel: the chart draws the usable trainings; "Prvi trening" and the empty texts count every training
const model=(ex,items,o={})=>{const list=sessions(items,{measure:o.measure,from:o.from}),c=Trend.counts(items,o.from);
  return Trend.model({cat:'Snaga',kg:'bar',measure:'sets',...ex},{sessions:list,total:c.total,inPeriod:c.inPeriod,now,period:o.period||'',compact:o.compact,weekStart:o.weekStart});};
const BAR={cat:'Snaga',kg:'bar'};

test('weighted lifts: the hero is the best set actually lifted and the change compares the same reps (or the same kg)',()=>{
  const vm=model(BAR,[lift(0,80,5),lift(1,80,6),lift(2,90,5),lift(3,100,5,{rirList:[2,2,1]})]);
  assert.equal(vm.type,'weight');
  assert.deepEqual([vm.hero.text,vm.hero.extra],['100 kg','× 5']);assert.match(vm.hero.label,/^Najbolja serija · /);
  assert.deepEqual([vm.change.dir,vm.change.text],[1,'20 kg']);assert.match(vm.change.label,/^od 7\. 9\. · oba puta 5 pon\.$/);
  assert.equal(vm.chartTitle,'Najteža serija po treningu, kg');assert.deepEqual(vm.bars.map(b=>b.v),[80,80,90,100]);
  // same kg, more reps: the change is in reps at that kg
  const reps=model(BAR,[lift(0,80,5),lift(1,90,5),lift(2,90,7)]);
  assert.deepEqual([reps.change.dir,reps.change.text],[1,'2 pon.']);assert.match(reps.change.label,/^na 90 kg, od 14\. 9\./);
});

test('the change can fall and is then said against the best: the latest comparable training against the first',()=>{
  const vm=model(BAR,[lift(0,90,5),lift(1,100,5),lift(2,90,5)]);
  assert.deepEqual([vm.hero.text,vm.change.dir,vm.change.text],['100 kg',0,'0 kg']);
  const down=model(BAR,[lift(0,100,5),lift(1,110,5),lift(2,90,5)]);
  assert.deepEqual([down.hero.text,down.change.dir,down.change.text],['110 kg',-1,'10 kg']);
  assert.match(down.change.label,/^Zadnji put, od 7\. 9\./);assert.equal(down.change.spoken,'(pad)');
  // nothing earlier at the same kg or the same reps: no arrow at all, and the note says why
  const none=model(BAR,[lift(0,80,5),lift(1,100,8)]);
  assert.equal(none.change,undefined);assert.match(none.note,/nema treninga s istim kg ni istim brojem ponavljanja, pa nema usporedbe/);
});

test('four true tiles: Proc. 1RM is a labelled estimate only for loaded strength lifts; RIR of the last training',()=>{
  const vm=model(BAR,[lift(0,80,5),lift(1,100,5,{rirList:[3,2,1]})]);
  assert.deepEqual(vm.tiles.map(t=>t.label),['Proc. 1RM','Ukupno tereta','Ponavljanja','RIR zadnji put']);
  assert.equal(vm.tiles[0].text,'≈116,5 kg');assert.equal(vm.tiles[1].text,'2,7 t');assert.equal(vm.tiles[2].text,'30');assert.equal(vm.tiles[3].text,'1–3');
  assert.match(vm.note,/Proc\. 1RM je procjena iz tvojih serija \(Epley, najviše 10 pon\.\)/);
  const swing=model({cat:'Kondicija',kg:'kb'},[lift(0,16,12),lift(1,24,12)]);
  assert.equal(swing.type,'weight');assert.equal(swing.tiles[0].label,'Najveći teret');assert.match(swing.note,/Visina i brzina se ne bilježe/);
  const db=model({cat:'Snaga',kg:'db'},[lift(0,15,8),lift(1,17.5,8)]);
  assert.equal(db.tiles[0].label,'Proc. 1RM, po bučici');assert.equal(db.tiles[1].label,'Ukupno tereta (po bučici)');
});

test('the same kg every time: the bars draw the reps at that kg, and the title says so',()=>{
  const items=[8,9,10,12].map((r,i)=>lift(i,20,r,{sides:true}));
  const vm=model({cat:'Snaga',kg:'db'},items);
  assert.deepEqual(vm.bars.map(b=>b.v),[8,9,10,12]);
  assert.equal(vm.chartTitle,'Ponavljanja na 20 kg po bučici, najbolja serija');
  assert.deepEqual([vm.change.text,vm.change.dir],['4 pon.',1]);assert.match(vm.hero.label,/po bučici, po strani/);
  const flat=model({cat:'Snaga',kg:'db'},[lift(0,20,8),lift(1,20,8)]);
  assert.deepEqual(flat.chartNotes.filter(Boolean),['Svaki put isto.']);
});

test('the same exercise twice in one training is one training: one bar, one table row, one count',()=>{
  const items=[lift(0,80,5),lift(1,90,5),{...lift(1,60,10),sets:2,setsDone:2},lift(2,100,5)];
  const list=sessions(items);
  assert.equal(list.length,3);assert.equal(list[1].items,2);assert.equal(list[1].rows.length,5);
  assert.equal(list[1].load.kg,90*15+60*20,'the summed load of both items');
  const vm=model(BAR,items);
  assert.equal(vm.bars.length,3);assert.equal(vm.history.rows.length,3);assert.equal(vm.bars[1].v,90,'the best across both');
  assert.match(vm.history.rows[1].main,/90×5 \/ 90×5 \/ 90×5 \/ 60×10 \/ 60×10/);
});

test('"Prvi trening" only for the first training ever; one training in a period says so instead',()=>{
  const first=model(BAR,[lift(9,100,5)]);
  assert.match(first.calm,/^Prvi trening s ovom vježbom\./);assert.equal(first.change,null);assert.deepEqual(first.bars,[]);
  const items=[lift(0,80,5),lift(9,100,5)],from=at(9)-DAY;
  const period=model(BAR,items,{from,period:'zadnjih 30 dana'});
  assert.match(period.calm,/^Jedan trening u razdoblju\. Odaberi dulje razdoblje za graf\./);assert.doesNotMatch(period.calm,/Prvi/);
  assert.match(period.hero.label,/· zadnjih 30 dana$/);
  const empty=model(BAR,items,{from:now+DAY});
  assert.match(empty.calm,/U odabranom razdoblju nema treninga/);
  assert.match(model(BAR,[]).calm,/^Još nema spremljenih treninga/);
});

test('every training counts for "Prvi trening" and the empty texts, also one the chart cannot draw',()=>{
  // an earlier training edited to "broj serija nepoznat": the newest is not the first, and the count says so
  const unknown=model(BAR,[lift(0,80,5,{historySetsUnknown:true,setsDone:undefined}),lift(9,100,5)]);
  assert.equal(Trend.counts([lift(0,80,5,{historySetsUnknown:true}),lift(9,100,5)]).total,2);
  assert.doesNotMatch(unknown.calm,/Prvi trening/);assert.match(unknown.calm,/^Samo jedan trening ima vrijednost za graf\./);
  // done once on one side only: there is a training, it just has no comparable value
  const oneSide=model({cat:'Snaga',kg:'db'},[lift(9,20,8,{sides:true,sideCounts:[1,1,1]})]);
  assert.equal(oneSide.calm,'Za ovaj trening nije zabilježena vrijednost koja se može usporediti.');
  assert.equal(model({cat:'Snaga',kg:'db'},[lift(8,20,8,{sides:true,sideCounts:[1,1,1]}),lift(9,20,8,{sides:true,sideCounts:[1,1,1]})]).calm,'Za ove treninge nije zabilježena vrijednost koja se može usporediti.');
  // another measure of the same exercise counts as a training too
  assert.doesNotMatch(model({cat:'Trup',kg:'',measure:'time'},[lift(0,0,10),timed(9,40,0)],{measure:'time'}).calm,/Prvi trening/);
  // skipped exercises are not trainings with it
  assert.match(model(BAR,[lift(0,80,5,{skipped:true}),lift(9,100,5)]).calm,/^Prvi trening/);
  // the chart says how many trainings it leaves out and why
  const left=model(BAR,[lift(0,80,5,{historySetsUnknown:true}),lift(1,80,5),lift(2,90,5)]);
  assert.ok(left.chartNotes.includes('Graf ne prikazuje treninge bez vrijednosti koja se može usporediti (1).'));
});

test('a recorded 0 is a value: the note says 0 ponavljanja, not "bez zabilježene vrijednosti"',()=>{
  const bw=model({cat:'Snaga',kg:''},[lift(0,0,10),lift(1,0,12),lift(2,0,0)]);
  assert.ok(bw.chartNotes.includes('Graf ne prikazuje treninge s 0 ponavljanja (1).'));
  assert.ok(!bw.chartNotes.some(t=>/bez zabilježene vrijednosti/.test(t)));
});

test('one loaded training: "s teretom" only when every training left out had no load; every note is said; an unknown kg is not 0 kg',()=>{
  // 0 kg × 8, 60 kg × 0, 60 kg with the set count unknown, 60 kg × 5: two of the left-out trainings had 60 kg
  const mixed=model(BAR,[lift(0,0,8),lift(1,60,5,{repsList:[0,0,0]}),lift(2,60,5,{historySetsUnknown:true,setsDone:undefined}),lift(3,60,5)]);
  assert.equal(mixed.calm,'Samo jedan trening ima vrijednost za graf. Graf ne prikazuje treninge bez tereta (1). Graf ne prikazuje treninge s 0 ponavljanja (1). Graf ne prikazuje treninge bez vrijednosti koja se može usporediti (1).');
  assert.equal(model(BAR,[lift(0,0,8),lift(3,60,5)]).calm,'Samo jedan trening s teretom. Graf ne prikazuje treninge bez tereta (1).');
  // a kg edited to unknown (or a gap in the kg list) is counted as no comparable value, never as "bez tereta"
  const gone=model(BAR,[lift(0,null,8,{historyKgUnknown:true}),lift(1,60,5,{kgList:[60,null,60]}),lift(2,60,5),lift(3,70,5)]);
  assert.ok(!gone.chartNotes.some(t=>/bez tereta/.test(t)),gone.chartNotes.join(' | '));
  const one=model(BAR,[lift(0,null,8,{historyKgUnknown:true}),lift(3,60,5)]);
  assert.equal(one.calm,'Samo jedan trening ima vrijednost za graf. Graf ne prikazuje treninge bez vrijednosti koja se može usporediti (1).');
});

test('the metric follows the exercise type',()=>{
  // bodyweight: most reps in one set; added kg is context, reps compare only at the same added kg; no 1RM
  const bw=model({cat:'Snaga',kg:''},[lift(0,0,12),lift(1,10,8),lift(2,0,15)]);
  assert.equal(bw.type,'reps');assert.equal(bw.hero.text,'15 pon.');assert.match(bw.change.label,/^od 7\. 9\.$/);assert.equal(bw.change.text,'3 pon.');
  assert.ok(!bw.tiles.some(t=>/1RM/.test(t.label)));
  // a timed hold: the longest hold
  const hold=model({cat:'Trup',kg:'',measure:'time'},[timed(0,30,0),timed(1,45,0)],{measure:'time'});
  assert.deepEqual([hold.type,hold.hero.text,hold.change.text],['hold','45 s','15 s']);assert.equal(hold.chartTitle,'Najdulji izdržaj po treningu, s');
  // timed with weight: the longest set at the same kg; never "ponavljanja u seriji"
  const carry=model({cat:'Snaga',kg:'kb',measure:'time'},[timed(0,40,20),timed(1,50,24),timed(2,60,20)],{measure:'time'});
  assert.deepEqual([carry.type,carry.hero.text,carry.hero.extra],['carry','60 s','× 20 kg']);
  assert.match(carry.change.label,/^na 20 kg, od 7\. 9\./);assert.equal(carry.change.text,'20 s');
  assert.doesNotMatch(JSON.stringify(carry),/ponavljanja u seriji|pon\./);
  // an own running drill: metres, no arrow
  const run=model({cat:'Kondicija',kg:'',run:true,runM:30},[lift(0,0,4,{runM:30}),lift(1,0,6,{runM:30})]);
  assert.deepEqual([run.type,run.hero.text,run.change],['run','540 m',undefined]);assert.match(run.note,/Metri su ponavljanja × 30 m/);
  // breath-hold sprints: the most sprints in one round
  const spr=model({cat:'Disanje',kg:'',breath:'sprint'},[lift(0,0,6,{sets:2,setsDone:2}),lift(1,0,8,{sets:3,setsDone:3})]);
  assert.deepEqual([spr.type,spr.hero.text,spr.change.text],['sprints','8 sprinteva','2 sprinta']);
  // Kondicija without weight: the reps with a note; jumps say height and speed are not recorded
  const drill=model({cat:'Kondicija',kg:''},[lift(0,0,6),lift(1,0,6)]);
  assert.deepEqual([drill.type,drill.hero.text],['count','18 pon. ukupno']);assert.match(drill.note,/ne bilježi se vrijeme ni udaljenost/);
  assert.match(model({cat:'Eksplozivnost',kg:''},[lift(0,0,5),lift(1,0,5)]).note,/visina, brzina ili teža varijanta/);
  // a timed Kondicija drill: total time per training
  assert.equal(model({cat:'Kondicija',kg:'',measure:'time'},[timed(0,30,0),timed(1,30,0)],{measure:'time'}).type,'timed');
  // calm breathing: a short summary, no load chart
  const calm=model({cat:'Disanje',kg:'',breath:'calm',measure:'time'},[timed(0,600,0,{sets:1,setsDone:1}),timed(1,300,0,{sets:1,setsDone:1})],{measure:'time',weekStart:at(1)});
  assert.equal(calm.type,'calm');assert.equal(calm.bars,undefined);assert.match(calm.calm,/Disanje se ne broji kao opterećenje/);
  assert.deepEqual(calm.tiles.map(t=>t.text),['15 min','7,5 min','5 min','10 min']);
});

test('a break of more than two weeks is said in the bar caption; captions and the table say value and date',()=>{
  const vm=model(BAR,[lift(0,80,5),lift(1,85,5),lift(5,90,5)]);
  assert.equal(vm.bars[2].gap,true);assert.match(vm.bars[2].cap,/· nakon 4 tj\. pauze$/);
  assert.match(vm.bars[0].cap,/^7\. 9\. · 80 kg × 5$/);assert.match(vm.bars[0].spoken,/^7\. 9\. 2026\. · 80 kg × 5$/);
});

test('bar labels are day and month only; the caption, the spoken label and the table keep the year of an earlier year',()=>{
  const items=[lift(6,100,5),lift(7,105,5),lift(8,110,5)],list=sessions(items),c=Trend.counts(items);
  const vm=Trend.model(BAR,{sessions:list,total:c.total,inPeriod:c.inPeriod,now:new Date('2027-01-12T10:00:00+01:00').getTime()});
  assert.deepEqual(vm.bars.map(b=>b.date),['19. 10.','26. 10.','2. 11.']);
  assert.match(vm.bars[0].cap,/^19\. 10\. 2026\. · /);assert.match(vm.bars[0].spoken,/^19\. 10\. 2026\. · /);assert.equal(vm.bars[0].cells[0],'19. 10. 2026.');
  assert.equal(vm.history.rows[0].date,'2. 11. 2026.');
});

test('the card: period, hero, at most 8 bars with the rest in the table, tiles; compact has two tiles and no table; text is escaped',()=>{
  const items=Array.from({length:10},(_,i)=>lift(i,60+5*i,5));
  const vm=model(BAR,items);vm.chips=[{v:'1m',label:'1 mj.',count:4,spoken:'Zadnjih 30 dana, 4 treninga'},{v:'all',label:'Sve',count:10,pressed:true,spoken:'Sve vrijeme, 10 treninga'}];
  const html=Trend.card(vm);
  assert.match(html,/<div class="tl-range-tabs xt-range" role="group" aria-label="Razdoblje"><button type="button" data-a="trendRange" data-v="1m"/);
  assert.match(html,/<p class="xt-big"><strong>105<\/strong> kg <span class="xt-x">× 5<\/span><\/p>/);
  assert.equal((html.match(/<button type="button" class="bc-bar"/g)||[]).length,8);
  assert.match(html,/Graf: zadnjih 8 od 10 treninga; svi su u tablici\./);
  assert.equal((html.match(/<dt>/g)||[]).length,4);assert.match(html,/<section class="xt-history"><h2>Treninzi<\/h2>/);assert.match(html,/Još 6 treninga/);
  assert.doesNotMatch(html,/bc-sr/,'the visible table holds every training');
  const compact=Trend.card(model(BAR,items,{compact:true}));
  assert.equal((compact.match(/<dt>/g)||[]).length,2);assert.doesNotMatch(compact,/xt-history|xt-note/);
  assert.match(compact,/Graf: zadnjih 8 od 10 treninga\./);assert.match(compact,/<table class="bc-sr">/);
  const bad='<img src=x onerror=bad()>',unsafe=Trend.card({type:bad,hero:{text:bad,label:bad,extra:bad},change:{dir:1,text:bad,label:bad},tiles:[{label:bad,text:bad}],calm:bad,note:bad,
    history:{title:bad,caption:bad,what:bad,extra:bad,show:1,rows:[{date:bad,main:bad,flag:bad,extra:bad}]},chips:[{v:bad,id:bad,label:bad,count:bad,spoken:bad}]});
  assert.doesNotMatch(unsafe,/<img/);assert.match(unsafe,/&lt;img src=x onerror=bad\(\)&gt;/);
});
