/* Pure calendar reconciliation. The caller supplies real protocol durations/content and
   history/live/skip locks. This module never reads or writes protocol doses or storage.
   appointments.week is the EFFECTIVE calendar week, not seasonWeek provenance.
   Missing appointments are manual removals unless an explicit pending record exists. */
const SeasonReplan = (() => {
  'use strict';
  const Plan=typeof module!=='undefined'&&module.exports?require('./season-plan.js'):SeasonPlan;
  const Month=typeof module!=='undefined'&&module.exports?require('./month-plan.js'):MonthPlan;
  const plain=x=>x&&typeof x==='object'&&!Array.isArray(x);
  const validId=id=>typeof id==='string'&&id.length>0&&id.length<=200&&!(id in Object.prototype);
  const validWeek=d=>Plan.validDate(d)&&Plan.monday(d)===d;
  const validKey=k=>['A','B','C'].includes(k);
  const number=n=>Number.isSafeInteger(n)&&n>=0&&n<=10000?n:0;
  const sameOccurrence=(a,b)=>a.id===b.id&&a.origin===b.origin&&!!a.extra===!!b.extra&&number(a.n)===number(b.n);
  const formatDate=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Zagreb',year:'numeric',month:'2-digit',day:'2-digit'});
  function localDate(now){
    const p=Object.fromEntries(formatDate.formatToParts(now).filter(p=>p.type!=='literal').map(p=>[p.type,p.value]));
    return p.year+'-'+p.month+'-'+p.day;
  }
  function cleanPending(input){
    const out={};if(!plain(input))return out;
    for(const [id,p] of Object.entries(input).slice(0,312)){
      if(!validId(id)||!plain(p)||!validWeek(p.week)||!validKey(p.key)||!Plan.validDate(p.origin)
        ||!Plan.validDate(p.lastDate)||Plan.monday(p.lastDate)!==p.week)continue;
      out[id]={week:p.week,key:p.key,origin:p.origin,extra:p.extra===true,n:number(p.n),lastDate:p.lastDate,
        lastTime:Plan.validTime(p.lastTime)?p.lastTime:'',reason:typeof p.reason==='string'?p.reason.slice(0,300):'Nema sigurnog termina.'};
    }
    return out;
  }
  function cleanTimes(input){
    const out={};if(!plain(input))return out;
    for(const [id,time] of Object.entries(input).slice(0,312))if(validId(id)&&Plan.validTime(time))out[id]=time;
    return out;
  }
  function replan(options={}){
    const source=plain(options.planDates)?options.planDates:{},pending=cleanPending(options.pending);
    const result={planDates:Month.clean(source),pending,moves:[],timeUpdates:{},warnings:[]};
    if(!Number.isFinite(options.now)||!Array.isArray(options.weeks)||!Array.isArray(options.appointments)){
      result.warnings.push('Za prilagodbu nedostaje vrijeme ili potvrđeni raspored.');return result;
    }
    const today=localDate(options.now),approved=new Map();
    for(const w of options.weeks.slice(0,104))if(plain(w)&&validWeek(w.weekStart)&&w.teamConfirmed===true)approved.set(w.weekStart,w);
    let affected=null;
    if(Array.isArray(options.changedDates)){
      affected=new Set();
      for(const d of options.changedDates.filter(Plan.validDate))for(const n of [-7,0,7])affected.add(Plan.monday(Plan.shift(d,n)));
    }
    // A manual placement of the same protocol supersedes its older pending occurrence.
    // Clear this before normalizing appointments so the abandoned entry cannot revive.
    for(const [origin,rows] of Object.entries(result.planDates))for(const row of rows){
      const wait=pending[row.id];
      if(row.kind==='protocol'&&row.to&&wait&&!sameOccurrence({...row,origin},{...wait,id:row.id}))delete pending[row.id];
    }
    const appointments=[];
    for(const raw of options.appointments.slice(0,624)){
      if(!plain(raw)||!validId(raw.id)||!validKey(raw.key)||!Plan.validDate(raw.date)||!Plan.validDate(raw.origin))continue;
      const ap={...raw,week:Plan.monday(raw.date),extra:raw.extra===true,n:number(raw.n)};
      const wait=pending[ap.id],waiting=!!wait&&sameOccurrence(ap,{...wait,id:ap.id})&&wait.week===ap.week;
      const row=(result.planDates[ap.origin]||[]).find(r=>r.kind==='protocol'&&r.id===ap.id&&!!r.extra===ap.extra&&number(r.n)===ap.n);
      // Explicitly removed extra occurrences cannot be recovered from protocol inventory.
      const present=!!row&&row.to===ap.date||!ap.extra&&!row&&ap.origin===ap.date;
      if(row&&row.to&&row.to!==ap.date){result.warnings.push('Termin '+ap.id+' promijenjen je; zadržan je postojeći raspored.');continue;}
      if(ap.skipped===true||row?.to===null&&!waiting){delete pending[ap.id];continue;}
      if(!present&&!waiting)continue;
      ap.present=present;ap.pending=waiting;
      const start=Plan.instant(ap.date,ap.time);
      ap.fixed=ap.locked===true||(!waiting&&(ap.date<today||ap.date===today&&(start===null||start<options.now)));
      if(ap.locked===true)delete pending[ap.id];
      appointments.push(ap);
    }
    // One time override belongs to one protocol. Manual duplicates are deliberately untouched.
    const counts=new Map();for(const ap of appointments)counts.set(ap.id,(counts.get(ap.id)||0)+1);
    const groups=new Map();for(const ap of appointments){const k=ap.week+'/'+ap.key;groups.set(k,(groups.get(k)||0)+1);}
    for(const ap of appointments)if(counts.get(ap.id)>1||groups.get(ap.week+'/'+ap.key)>1){
      ap.fixed=true;result.warnings.push('Više termina za '+ap.key+' u tjednu '+ap.week+' ostavljeno je bez promjene.');
    }
    const movable=appointments.filter(ap=>!ap.fixed&&approved.has(ap.week)&&(!affected||affected.has(ap.week))&&Plan.shift(ap.week,6)>=today);
    const moving=new Set(movable);
    const fixed=appointments.filter(ap=>ap.present&&!moving.has(ap));
    const other=Array.isArray(options.otherSessions)?options.otherSessions.filter(s=>plain(s)&&Plan.validDate(s.date)):[];
    // Remove only the exact movable occurrences; completed, live and manual appointments remain.
    for(const ap of movable)if(ap.present)result.planDates=Month.put(result.planDates,ap.origin,{kind:'protocol',id:ap.id,to:null,extra:ap.extra,n:ap.n});
    const weeks=[...new Set(movable.map(ap=>ap.week))].sort();
    for(const week of weeks){
      const selected=movable.filter(ap=>ap.week===week),settings=approved.get(week),byKey=new Map(selected.map(ap=>[ap.key,ap]));
      const specs=Object.fromEntries(selected.map(ap=>[ap.key,{durationMin:ap.durationMin,heavyLegs:ap.heavyLegs,easy:ap.easy,
        preferred:{date:ap.date,time:ap.time}}]));
      const adjacentTeamSessions=options.weeks.flatMap(w=>[...(Array.isArray(w.teamSessions)?w.teamSessions:[]),
        ...(Array.isArray(w.adjacentTeamSessions)?w.adjacentTeamSessions:[])])
        .filter(s=>plain(s)&&Plan.validDate(s.date)&&s.date>=Plan.shift(week,-7)&&s.date<=Plan.shift(week,13));
      const uniqueTeam=[...new Map(adjacentTeamSessions.map(s=>[JSON.stringify(s),s])).values()];
      const proposal=Plan.scheduleWeek({...settings,weekStart:week,requestedKeys:[...byKey.keys()],sessionSpecs:specs,
        matches:options.matches||[],earliestDate:today,earliestAt:options.now,existingSessions:other,
        adjacentTeamSessions:uniqueTeam,
        fixedSessions:fixed.map(ap=>({date:ap.date,time:ap.time,durationMin:ap.durationMin,key:ap.key,heavyLegs:ap.heavyLegs,easy:ap.easy}))});
      for(const ap of selected){
        const slot=proposal.sessions.find(s=>s.key===ap.key);
        if(slot){
          result.planDates=Month.put(result.planDates,ap.origin,{kind:'protocol',id:ap.id,to:slot.date,extra:ap.extra,n:ap.n});
          if(slot.time!==ap.time)result.timeUpdates[ap.id]=slot.time;
          if(!ap.present||slot.date!==ap.date||slot.time!==ap.time)result.moves.push({id:ap.id,from:ap.present?ap.date:null,to:slot.date,time:slot.time,
            reason:ap.present?'Termin usklađen s utakmicama i ekipom.':'Ponovno je pronađen siguran termin.'});
          delete pending[ap.id];fixed.push({...ap,date:slot.date,time:slot.time,present:true});
        }else{
          const reason=proposal.unscheduled.find(s=>s.key===ap.key)?.reason||'Nema sigurnog termina uz potvrđeni raspored.';
          const next={week:ap.week,key:ap.key,origin:ap.origin,extra:ap.extra,n:ap.n,lastDate:ap.date,lastTime:Plan.validTime(ap.time)?ap.time:'',reason};
          if(ap.present||JSON.stringify(pending[ap.id])!==JSON.stringify(next))result.moves.push({id:ap.id,from:ap.present?ap.date:null,to:null,time:'',reason});
          pending[ap.id]=next;
        }
      }
    }
    result.warnings=[...new Set(result.warnings)];
    return result;
  }
  return {cleanPending,cleanTimes,replan};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=SeasonReplan;
