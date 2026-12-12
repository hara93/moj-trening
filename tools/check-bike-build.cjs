'use strict';
// The bike page asks the server which BUILD is current and reloads into it. The stamp must exist once, and the page's own
// pattern must find it, or a browser holding an old copy never learns there is a new one.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const page=fs.readFileSync(path.join(__dirname,'../bicikl/index.html'),'utf8');

test('the bike page carries one BUILD stamp that its own update check can read',()=>{
  const stamps=page.match(/const BUILD = '[^']+';/g)||[];
  assert.equal(stamps.length,1);
  const found=/const BUILD = '([^']+)';/.exec(page);
  assert.match(found[1],/^\d{4}-\d{2}-\d{2}\.\d+$/);
  assert.match(page,/fetch\(location\.pathname \+ '\?check=' \+ updAsked, \{cache: 'no-store'\}\)/);
});

// The page's training logic (Core) has no DOM in it, so it runs here as it stands in the page.
const vm=require('node:vm');
const coreSrc=/const Core = \(\(\) => \{[\s\S]*?\n\}\)\(\);/.exec(page);
const Core=vm.runInNewContext(coreSrc[0]+'; Core');
// watts per rpm of a knob position, the shape the page's own demo bike uses
const kOf=r=>.25+.012*r+.00045*r*r;
const mapOf=rs=>Object.fromEntries(rs.map(r=>[String(r),{n:10,k:kOf(r)}]));

test('a sprint gets a knob position from the power held in sprints, at the middle of the sprint cadence',()=>{
  assert.equal(Core.sprintW({ftp:200}),340);
  assert.equal(Core.sprintW({ftp:200,sprintW:500}),500);
  // a saved value far below a sprint (a ride where the rider did not sprint) never drags the position under the sprint floor
  assert.equal(Core.sprintW({ftp:200,sprintW:100}),260);
  assert.equal(Core.sprintLearn({ftp:200},430),430);
  assert.equal(Core.sprintLearn({ftp:200,sprintW:400},500),450);
  const r=Core.suggestRes(mapOf([20,30,40,50,60]),Core.sprintW({ftp:200}),Core.SPRINT_CAD);
  assert.ok(r>=63&&r<=68,'got '+r);
  assert.ok(Math.abs(kOf(r)*Core.SPRINT_CAD-340)<30);
  const known=Core.sprintRes(mapOf([20,30,40,50,60]),{ftp:200});assert.equal(known.r,r);assert.equal(known.rough,false);
  // a knob measured only up to middle positions: the usual reach gives nothing, a sprint gets a value marked as one to try.
  // The straight line lands on the heavy side of the curve (about 65 here), never on the light one.
  assert.equal(Core.suggestRes(mapOf([20,25,30,37,45]),340,Core.SPRINT_CAD),null);
  const first=Core.sprintRes(mapOf([20,25,30,37,45]),{ftp:200});
  assert.equal(first.rough,true);assert.ok(first.r>=65&&first.r<=73,'got '+first.r);
  // two neighbouring positions with nearly equal readings do not decide the line (44 and 45 alone would give no number at all)
  const noisy=mapOf([20,30,40,44,45]);noisy['45'].k=noisy['44'].k+.002;
  const calm=Core.sprintRes(noisy,{ftp:200});
  assert.equal(calm.rough,true);assert.ok(calm.r>=65&&calm.r<=80,'got '+calm.r);
  // measured only at easy positions: more than 40 positions away is no longer a value worth trying
  assert.equal(Core.sprintRes(mapOf([20,25,30,34,37]),{ftp:200}),null);
  // nothing measured at all: no number
  assert.equal(Core.sprintRes({}, {ftp:200}),null);
  assert.equal(Core.sprintRes(mapOf([5,10]),{ftp:300}),null);
});

test('the page shows the sprint position before the sprint starts and learns sprint power only from a saved ride',()=>{
  assert.match(page,/ride\.nsug = n && n\.max && !t\.max && spr \? spr\.r : null;/);
  assert.match(page,/const pre = ride\.nsug && left <= 8;/);
  assert.match(page,/if \(e\.sprintW\) profile\.sprintW = Core\.sprintLearn\(profile, e\.sprintW\);/);
});
