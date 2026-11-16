'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const MonthPlan=require('../month-plan.js'),HistoryModel=require('../history-model.js'),TodayModel=require('../today-model.js');
const source=fs.readFileSync(require('node:path').join(__dirname,'../app.js'),'utf8');
const block=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));
function context(log,checks={}) {
  const S={log,ex:{lift:{cat:'Snaga',zones:['Kuk']}},settings:{morningChecks:checks}};
  const c={S,HistoryModel,MonthPlan,TodayModel,dateKey:MonthPlan.key,warmupPart:TodayModel.warmupPart};
  vm.createContext(c);vm.runInContext(block('function seasonExposures(','function seasonTemplates('),c);return c;
}
const day='2026-01-06',at=new Date(day+'T12:00:00').getTime();
const item={exId:'lift',measure:'reps',sets:3,setsDone:3,reps:8,kg:30,rirList:[3,3,3],done:true};
test('season progression carries incomplete original work into the evidence gate',()=>{
  const c=context([{kind:'protocol',at,items:[{...item,setsDone:2}]}]);
  const rows=c.seasonExposures('lift')[0].sets;
  assert.equal(rows.filter(s=>s.done).length,2);assert.equal(rows.at(-1).done,false);
});
test('season evidence uses shared inherited warm-up rules and keeps actual work',()=>{
  const c=context([{kind:'protocol',at,items:[{...item,section:'Zagrijavanje za utege'},{...item},{...item,section:'Glavni dio'}]}]);
  assert.equal(c.seasonExposures('lift').length,1);
});
test('recorded pain on training day or the next morning blocks season progression',()=>{
  for(const date of [day,MonthPlan.shift(day,1)]) {
    const c=context([{kind:'protocol',at,items:[item]}],{[date]:{date,pain:3,painNew:true}});
    assert.equal(c.seasonExposures('lift')[0].sets.at(-1).done,false);
  }
  assert.ok(context([{kind:'protocol',at,items:[item]}]).seasonExposures('lift')[0].sets.every(s=>s.done));
});
test('season snapshots have no competing generic progression candidate or suggestion',()=>{
  const c={P:{mode:'ex',ref:{kind:'protocol',id:'s'}},S:{pr:{s:{seasonWeek:'2026-01-05',items:[item]}}},progN:()=>2};
  vm.createContext(c);
  vm.runInContext(block('function progCandidates(','const progN ='),c);
  vm.runInContext(block('function progSuggestions(','const e1rm ='),c);
  assert.equal(c.progCandidates().length,0);assert.equal(c.progSuggestions().length,0);
});
