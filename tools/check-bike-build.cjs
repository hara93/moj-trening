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
