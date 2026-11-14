'use strict';
// 1.26.0: the one bar chart of the app (bar-chart.js): round axis values, the 8-bar window, date labels, the three modes.
const test=require('node:test'),assert=require('node:assert/strict');
const Chart=require('../bar-chart.js');
const day=new Date(2026,8,7).getTime(),DAY=864e5;
const bars=n=>Array.from({length:n},(_,i)=>({v:10+i,date:(7+i)+'. 9.',cap:(7+i)+'. 9. · '+(10+i)+' kg',cells:[(7+i)+'. 9.',(10+i)+' kg'],at:day+i*DAY}));

test('the axis is 3 to 5 round steps from 0 whose top is the closest round value at or above the maximum',()=>{
  const cases=[[60,true,60,[0,20,40,60]],[110,false,125,[0,25,50,75,100,125]],[12,true,12,[0,3,6,9,12]],[7,true,8,[0,2,4,6,8]],[22,true,25,[0,5,10,15,20,25]],
    [3570,false,4000,[0,1000,2000,3000,4000]],[128.5,false,150,[0,50,100,150]]];
  for(const [max,ints,top,ticks] of cases)assert.deepEqual(Chart.axis(max,ints),{top,ticks},'axis('+max+')');
  for(let max=1;max<=2500;max+=max<40?1:max<400?7:61){
    for(const ints of [true,false]){
      const a=Chart.axis(max,ints),steps=a.ticks.length-1;
      assert.ok(a.top>=max,'no bar leaves the plot: '+max);
      assert.equal(a.ticks[0],0);assert.equal(a.ticks.at(-1),a.top);
      if(max>=3)assert.ok(steps>=3&&steps<=5,'3 to 5 steps for '+max+': '+a.ticks);
      if(ints)assert.ok(a.ticks.every(t=>Number.isInteger(t)),'counts get whole steps: '+a.ticks);
      assert.ok(a.top<=max*2,'the top stays near the maximum: '+max+' → '+a.top);
    }
  }
  assert.deepEqual(Chart.axis(0,true),{top:1,ticks:[0,1]});
});

test('at most 8 bars are drawn, the newest ones; the rest are counted in a note and kept in the table',()=>{
  assert.deepEqual(Chart.recent(bars(12)).shown.map(b=>b.v),[14,15,16,17,18,19,20,21]);
  assert.equal(Chart.recent(bars(12)).hidden,4);assert.equal(Chart.recent(bars(5)).hidden,0);assert.equal(Chart.MAX,8);
  const html=Chart.render({bars:bars(12),title:'Najteža serija po treningu, kg',restWhere:'svi su u tablici'});
  assert.equal((html.match(/<button type="button" class="bc-bar"/g)||[]).length,8);
  assert.match(html,/Graf: zadnjih 8 od 12 treninga; svi su u tablici\./);
  const table=html.slice(html.indexOf('<table class="bc-sr">'));
  assert.equal((table.match(/<th scope="row">/g)||[]).length,12,'the hidden table has every bar, the newest first');
  assert.ok(table.indexOf('18. 9.')<table.indexOf('7. 9.'));
  assert.doesNotMatch(Chart.render({bars:bars(8)}),/Graf: zadnjih/);
});

test('the newest bar is chosen first: one Tab stop, aria-current, its value in the caption, the steps say where it stands',()=>{
  const html=Chart.render({bars:bars(3),title:'Kg',label:'Kg po treningu'});
  assert.equal((html.match(/tabindex="0"/g)||[]).length,1);assert.equal((html.match(/tabindex="-1"/g)||[]).length,2);
  assert.match(html,/data-i="2" data-cap="9\. 9\. · 12\u00a0kg" tabindex="0" aria-current="true"/);
  assert.match(html,/<p role="status" aria-live="polite">9\. 9\. · 12\u00a0kg<\/p>/);
  assert.match(html,/aria-label="Prethodni" aria-disabled="false"/);assert.match(html,/aria-label="Sljedeći" aria-disabled="true"/);
  assert.match(html,/role="group" aria-label="Kg po treningu"/);assert.match(html,/aria-labelledby="bc-\d+"/);
  assert.match(Chart.render({bars:bars(3),selected:0}),/data-i="0"[^>]*tabindex="0" aria-current="true"/);
});

test('date labels are counted back from the last bar; the chosen one always shows and its neighbours step aside',()=>{
  assert.deepEqual(Chart.dateStates(bars(5),4),['on','on','on','on','sel']);
  assert.deepEqual(Chart.dateStates(bars(8),7),['','on','','on','','on','','sel']);
  assert.deepEqual(Chart.dateStates(bars(8),4),['','on','','','sel','','','on']);
  // charts without a caption ('buttons', 'static') show every label
  assert.deepEqual(Chart.dateStates(bars(8),7,true),['on alt','on','on alt','on','on alt','on','on alt','sel'],'the in-between ones show when the row is wide enough');
  assert.match(Chart.render({mode:'static',bars:Array.from({length:8},(_,i)=>({v:i+1,date:i+'. 1.'}))}),/<div class="bc-dates n8" aria-hidden="true">/);
  assert.match(Chart.render({bars:Array.from({length:8},(_,i)=>({v:i+1,date:i+'. 1.'}))}),/<div class="bc-dates" aria-hidden="true">/,'select mode has a caption and keeps every other label');
  const gap=bars(8);gap[2].gap=true;
  assert.equal(Chart.dateStates(gap,7)[2],'on','the bar after a break gets its date');
});

test('a zero has no bar and an unknown value is not drawn; stacked parts and the average line keep their meaning',()=>{
  const html=Chart.render({mode:'static',label:'x',bars:[{v:0,date:'a'},{v:3,date:'b'},{v:null,date:'c'}]});
  assert.equal((html.match(/class="bc-fill/g)||[]).length,1);assert.equal((html.match(/class="bc-bar(?: [^"]*)?"/g)||[]).length,2);
  const stack=Chart.render({bars:[{segs:[{v:300,cls:'bt1'},{v:100,cls:'bt2'}],cap:'a'},{segs:[{v:200,cls:'bt1'},{v:0,cls:'bt2'}],cap:'b'}],avg:{v:500,text:'prosjek 500 m'}});
  assert.match(stack,/class="bc-fill bc-stack"[^>]*><span class="bc-seg bt1" style="flex:300 1 0"><\/span><span class="bc-seg bt2" style="flex:100 1 0">/);
  assert.match(stack,/class="bc-avg" style="bottom:100\.00%" aria-hidden="true"><b>prosjek 500 m<\/b>/,'the axis reaches the average (500), above the tallest bar');
  assert.match(stack,/class="bc-fill bc-stack" style="height:80\.00%"/,'400 of 500');
  assert.equal(Chart.render({bars:[]}),'');
});

test('the host\'s own buttons keep their data and labels; a picture has one name and no buttons; every text is escaped',()=>{
  const own=Chart.render({mode:'buttons',barsCls:'tl-day-controls',unit:'j.n.',bars:[{v:5,mark:'5*',attrs:{'data-a':'trainingLoadDetail','data-date':'2026-11-05','aria-label':'5. 11.: 5 jedinica napora poznato','aria-current':'date'}}]});
  assert.match(own,/<div class="bc-bars tl-day-controls" role="group"/);
  assert.match(own,/<button type="button" class="bc-bar" data-a="trainingLoadDetail" data-date="2026-11-05" aria-label="5\. 11\.: 5 jedinica napora poznato" aria-current="date">/);
  assert.match(own,/<span class="bc-mark">5\*<\/span>/);assert.match(own,/<i>j\.n\.<\/i>/);assert.doesNotMatch(own,/bc-cap|bc-sr/);
  const picture=Chart.render({mode:'static',cls:'pg-activity-chart',label:'Broj treninga',bars:[{v:2,mark:'2',cur:true}]});
  assert.match(picture,/<figure class="bc pg-activity-chart bc-marked" data-mode="static" data-sel="0" role="img" aria-label="Broj treninga">/);
  assert.doesNotMatch(picture,/<button|role="group"/);
  const bad='<img src=x onerror=bad()>',unsafe=Chart.render({title:bad,label:bad,notes:[bad],bars:[{v:1,cap:bad,date:bad,spoken:bad,mark:bad,cells:[bad,bad]},{v:2,cap:bad,date:bad}]});
  assert.doesNotMatch(unsafe,/<img/);assert.match(unsafe,/&lt;img src=x onerror=bad\(\)&gt;/);
});

test('the caption keeps a number and its unit together (no-break space)',()=>{
  const html=Chart.render({bars:[{v:1,cap:'21. 9. – 27. 9. · 1 km · brzo 1 km'},{v:2,cap:'28. 9. · 5,6 t · nakon 4 tj. pauze'}]});
  assert.match(html,/data-cap="21\. 9\. – 27\. 9\. · 1\u00a0km · brzo 1\u00a0km"/);
  assert.match(html,/<p role="status" aria-live="polite">28\. 9\. · 5,6\u00a0t · nakon 4\u00a0tj\. pauze<\/p>/);
});
