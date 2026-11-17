'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Plan=require('../season-plan.js'),Month=require('../month-plan.js'),Model=require('../season-replan.js');
const team=(date,intensity='medium',time='18:00')=>({date,time,durationMin:90,intensity});
const week=()=>({weekStart:'2026-11-16',teamConfirmed:true,coverageUntil:'2026-11-29',
  teamSessions:[team('2026-11-16','low'),team('2026-11-17','high'),team('2026-11-18'),team('2026-11-20','low')]});
const matches=[{date:'2026-11-15',time:'14:00',status:'played'},{date:'2026-11-22',time:'14:00'},{date:'2026-11-29',time:'14:00'}];
function fixture(){
  const w=week(),slots=Plan.scheduleWeek({...w,matches}).sessions;
  const appointments=slots.map(s=>({...s,id:'season-20261116-'+s.key.toLowerCase(),origin:s.date,extra:true,n:0,week:w.weekStart,
    heavyLegs:s.key==='A',easy:false,name:'Moj promijenjeni naziv '+s.key,items:[{exId:'bench-press',kg:32.5,reps:9}]}));
  const planDates=appointments.reduce((map,a)=>Month.put(map,a.origin,{kind:'protocol',id:a.id,to:a.date,extra:a.extra,n:a.n}),{});
  return {now:Plan.instant('2026-11-16','06:00'),planDates,pending:{},weeks:[w],matches,appointments,otherSessions:[]};
}
const busy=w=>({...w,teamSessions:Array.from({length:7},(_,i)=>team(Plan.shift(w.weekStart,i)))});
const rows=map=>Object.values(map).flat();
test('valid appointments stay in place and inputs, protocol names and doses are untouched',()=>{
  const input=fixture(),before=JSON.stringify(input),out=Model.replan(input);
  assert.deepEqual(out.planDates,input.planDates);assert.deepEqual(out.moves,[]);assert.deepEqual(out.pending,{});
  assert.deepEqual(out.timeUpdates,{});assert.equal(JSON.stringify(input),before);
});
test('team timing changes move conflicting appointments and preserve spacing, identity and origin',()=>{
  const input=fixture(),a=input.appointments.find(s=>s.key==='A'),b=input.appointments.find(s=>s.key==='B');
  input.weeks[0].teamSessions=input.weeks[0].teamSessions.map(s=>s.date===a.date?{...s,time:'09:00'}:s);
  const out=Model.replan(input);assert.equal(out.moves.length,2);assert.equal(out.moves[0].id,a.id);
  assert.equal(out.moves[0].to,a.date);assert.notEqual(out.moves[0].time,a.time);
  assert.deepEqual(out.planDates[b.origin],input.planDates[b.origin]);assert.equal(rows(out.planDates).filter(r=>r.id===a.id).length,1);
  assert.ok(Plan.instant(out.moves[1].to,out.moves[1].time)-Plan.instant(out.moves[0].to,out.moves[0].time)>=24*3600000);
});
test('no-fit removes calendar appointments, preserves pending identity, and restores the same workouts later',()=>{
  const input=fixture(),out=Model.replan({...input,weeks:input.weeks.map(busy)});
  assert.equal(rows(out.planDates).length,0);assert.equal(Object.keys(out.pending).length,2);
  assert.ok(out.moves.every(m=>m.to===null&&m.reason));
  const restored=Model.replan({...input,planDates:out.planDates,pending:out.pending});
  assert.deepEqual(restored.planDates,input.planDates);assert.deepEqual(restored.pending,{});
  assert.deepEqual(restored.moves.map(m=>m.id).sort(),input.appointments.map(a=>a.id).sort());
});
test('pending dates already passed may move within their week, but expired weeks do not carry forward',()=>{
  const input=fixture(),b=input.appointments.find(s=>s.key==='B'),out=Model.replan({...input,weeks:input.weeks.map(busy)});
  const next=Model.replan({...input,appointments:[b],planDates:out.planDates,pending:{[b.id]:out.pending[b.id]},now:Plan.instant('2026-11-18','06:00')});
  assert.equal(next.moves.length,1);assert.ok(next.moves[0].to>='2026-11-18');assert.equal(next.pending[b.id],undefined);
  const expired=Model.replan({...input,planDates:out.planDates,pending:out.pending,now:Plan.instant('2026-11-23','06:00')});
  assert.deepEqual(expired.pending,out.pending);assert.deepEqual(expired.moves,[]);assert.deepEqual(expired.planDates,{});
});
test('recorded or live sessions stay fixed and remaining-key planning never recreates them',()=>{
  const input=fixture(),a=input.appointments.find(s=>s.key==='A');a.locked=true;
  const out=Model.replan({...input,weeks:input.weeks.map(busy)});
  assert.deepEqual(out.planDates[a.origin],input.planDates[a.origin]);assert.equal(out.pending[a.id],undefined);
  assert.ok(out.moves.every(m=>m.id!==a.id));assert.equal(Object.keys(out.pending).length,1);
});
test('manual removals and explicit skipped occurrences are never recreated',()=>{
  const input=fixture(),a=input.appointments.find(s=>s.key==='A');
  const removed=Month.put(input.planDates,a.origin,{kind:'protocol',id:a.id,to:null,extra:true,n:a.n});
  const out=Model.replan({...input,planDates:removed});assert.equal(rows(out.planDates).some(r=>r.id===a.id),false);
  assert.equal(out.pending[a.id],undefined);
  a.skipped=true;const skip=Model.replan(input);assert.ok(skip.moves.every(m=>m.id!==a.id));assert.equal(skip.pending[a.id],undefined);
});
test('manual nonseason appointments are preserved and reserve their dates',()=>{
  const input=fixture(),a=input.appointments.find(s=>s.key==='A');
  input.planDates=Month.put(input.planDates,a.date,{kind:'protocol',id:'manual-workout',to:a.date,extra:true});
  input.otherSessions=[{date:a.date,time:'08:00',durationMin:60}];const out=Model.replan(input);
  assert.ok(rows(out.planDates).some(r=>r.id==='manual-workout'));assert.ok(!out.moves.some(m=>m.to===a.date));
});
test('manual placement elsewhere supersedes pending, even in an unapproved week',()=>{
  const input=fixture(),a=input.appointments.find(s=>s.key==='A'),out=Model.replan({...input,weeks:input.weeks.map(busy)});
  const manual={...a,origin:'2026-11-24',date:'2026-11-24',week:'2026-11-23'};
  const planDates=Month.put(out.planDates,manual.origin,{kind:'protocol',id:a.id,to:manual.date,extra:true});
  const next=Model.replan({...input,planDates,pending:out.pending,appointments:[a,manual]});
  assert.equal(next.pending[a.id],undefined);assert.deepEqual(next.planDates,planDates);
  const removed=Model.replan({...input,planDates:{},pending:next.pending,appointments:[a,manual]});
  assert.equal(rows(removed.planDates).some(r=>r.id===a.id),false,'removing manual placement cannot resurrect abandoned pending');
});
test('changed-date scope includes neighboring weeks but does not touch unapproved or unrelated weeks',()=>{
  const input=fixture();
  const untouched=Model.replan({...input,weeks:input.weeks.map(busy),changedDates:['2026-12-07']});
  assert.deepEqual(untouched.planDates,input.planDates);assert.deepEqual(untouched.moves,[]);
  const adjacent=Model.replan({...input,weeks:input.weeks.map(busy),changedDates:['2026-11-23']});
  assert.equal(Object.keys(adjacent.pending).length,2);
  const noApproval=Model.replan({...input,weeks:[{...busy(input.weeks[0]),teamConfirmed:false}]});
  assert.deepEqual(noApproval.planDates,input.planDates);
});
test('effective moved week is used while origin and occurrence number remain stable',()=>{
  const input=fixture(),a={...input.appointments.find(a=>a.key==='B'),date:'2026-11-24',week:'2026-11-16',n:2};
  const w={weekStart:'2026-11-23',teamConfirmed:true,coverageUntil:'2026-12-06',teamSessions:[]};
  const planDates=Month.put({},a.origin,{kind:'protocol',id:a.id,to:a.date,extra:true,n:2});
  const out=Model.replan({...input,planDates,appointments:[a],weeks:[w],matches:[]});
  assert.deepEqual(out.planDates,planDates);assert.deepEqual(out.moves,[]);
});
test('fixed strength and team sessions from neighboring weeks protect recovery',()=>{
  const date='2026-12-07',id='season-existing-b',w={weekStart:date,teamConfirmed:true,coverageUntil:'2026-12-20',teamSessions:[],availableTimes:['06:00']};
  const ap={id,key:'B',date,time:'06:00',origin:date,extra:true,durationMin:45,heavyLegs:false};
  const input={now:Plan.instant(date,'05:00'),weeks:[w,{weekStart:'2026-11-30',teamConfirmed:true,teamSessions:[{date:'2026-12-06',time:'23:00',durationMin:120,intensity:'medium'}]}],
    appointments:[ap],planDates:Month.put({},date,{kind:'protocol',id,to:date,extra:true}),pending:{},matches:[]};
  const out=Model.replan(input);assert.equal(out.moves.length,1);assert.notEqual(out.moves[0].to,date);
  const fixed={id:'season-prior-a',key:'A',date:'2026-12-06',origin:'2026-12-06',time:'20:00',durationMin:60,heavyLegs:true,extra:true,locked:true};
  const heavy={...ap,key:'A',heavyLegs:true};
  const p=Model.replan({...input,weeks:[w],appointments:[heavy,fixed],planDates:Month.put(input.planDates,fixed.origin,{kind:'protocol',id:fixed.id,to:fixed.date,extra:true})});
  assert.ok(p.moves[0].to>='2026-12-09');
});
test('sanitizers reject malformed/prototype values, bound storage, and do not mutate input',()=>{
  const input=fixture(),out=Model.replan({...input,weeks:input.weeks.map(busy)}),before=JSON.stringify(out.pending);
  const bad=JSON.parse('{"__proto__":{"week":"2026-11-16"},"x":{"week":"bad"}}');
  assert.deepEqual(Model.cleanPending(bad),{});assert.equal(JSON.stringify(Model.cleanPending(out.pending)),before);
  assert.deepEqual(Model.cleanTimes(JSON.parse('{"__proto__":"10:00","good":"10:00","bad":"24:00"}')),{good:'10:00'});
  const many=Object.fromEntries(Array.from({length:400},(_,i)=>['id'+i,'10:00']));assert.equal(Object.keys(Model.cleanTimes(many)).length,312);
});
