'use strict';
// Offline, each page falls back to its own saved app: bicikl/ to the bike trainer, everything else to the main app.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const repo=path.resolve(__dirname,'..');
const BASE='https://hara93.github.io/moj-trening/';

function worker(){
  const handlers={},store=new Map();
  const key=u=>new URL(typeof u==='string'?u:u.url,BASE+'sw.js').href;
  const cache={match:u=>Promise.resolve(store.get(key(u))),put:(u,r)=>{store.set(key(u),r);return Promise.resolve();},
    addAll:us=>{us.forEach(u=>store.set(key(u),{page:key(u)}));return Promise.resolve();},keys:()=>Promise.resolve([])};
  const ctx={URL,Set,Promise,setTimeout,clearTimeout,Response:class{constructor(b,o){this.status=o&&o.status;}static error(){return {error:true};}},
    Request:class{constructor(u){this.url=key(u);}},location:new URL(BASE+'sw.js'),
    caches:{open:()=>Promise.resolve(cache),keys:()=>Promise.resolve([])},
    fetch:()=>Promise.reject(new TypeError('offline')),
    self:{addEventListener:(t,f)=>{handlers[t]=f;},skipWaiting(){},clients:{claim(){}}}};
  vm.runInNewContext(fs.readFileSync(path.join(repo,'sw.js'),'utf8'),ctx);
  return {handlers,store};
}
async function install(w){let p;w.handlers.install({waitUntil:x=>{p=x;}});await p;}
async function open(w,url){
  let res;
  w.handlers.fetch({request:{method:'GET',url,mode:'navigate',headers:{has:()=>false},destination:'document'},clientId:'',resultingClientId:'c1',
    respondWith:p=>{res=p;},waitUntil(){}});
  return res;
}

test('offline, bicikl/ opens the saved bike trainer, not the main app',async()=>{
  const w=worker();await install(w);
  assert.equal((await open(w,BASE+'bicikl/')).page,BASE+'bicikl/index.html');
  assert.equal((await open(w,BASE+'bicikl/index.html')).page,BASE+'bicikl/index.html');
  assert.equal((await open(w,BASE+'bicikl/?x=1')).page,BASE+'bicikl/index.html');
});
test('offline, the main app still opens its own page',async()=>{
  const w=worker();await install(w);
  assert.equal((await open(w,BASE)).page,BASE);
  assert.equal((await open(w,BASE+'?tab=today')).page,BASE+'index.html');
});
