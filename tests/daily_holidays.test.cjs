const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const ical = require('node-ical');

// The project tests exercise both the helper logic and the frontend-rendering behavior.
const sourceDir = process.env.DAILY_HOLIDAYS_SOURCE || path.join(__dirname, '..');
const fixture = 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\n' +
  [['one','20261231','Candy\\, Cake & Tea'], ['two','20270101','New Year'], ['three','20270101','New Year']]
    .map(([uid,date,title]) => `BEGIN:VEVENT\r\nUID:${uid}\r\nDTSTART;VALUE=DATE:${date}\r\nSUMMARY:${title}\r\nEND:VEVENT\r\n`).join('') + 'END:VCALENDAR\r\n';

// This helper creates a minimal NodeHelper environment with a fake fetch implementation.
function helper(fetcher) {
  const module = {exports:{}};
  vm.runInNewContext(fs.readFileSync(path.join(sourceDir,'node_helper.js'),'utf8'), {
    require: name => name === 'node_helper' ? {create:x=>x} : ical,
    module, fetch:fetcher, URL, AbortSignal, Date, Intl, console:{error() {}}
  });
  const h=module.exports; h.start(); h.messages=[];
  h.sendSocketNotification=(name,payload)=>h.messages.push({name,payload}); return h;
}
const payload = {dates:['2026-12-31','2027-01-01'],timeZone:'America/New_York'};

test('parses both dates across year rollover, unescapes text, deduplicates and caches', async()=>{
  let calls=0;
  const h=helper(async (url, options)=>{
    calls++;
    assert.equal(url.searchParams.get('tz'),'America/New_York');
    assert.equal(options.headers.Accept,'text/calendar');
    return {ok:true,text:async()=>fixture};
  });
  await h.socketNotificationReceived('DAILY_HOLIDAYS_REQUEST',payload);
  assert.equal(h.messages[0].payload.holidays[0].join(', '),'Candy, Cake & Tea');
  assert.equal(h.messages[0].payload.holidays[1].join(', '),'New Year');
  await h.socketNotificationReceived('DAILY_HOLIDAYS_REQUEST',payload);assert.equal(calls,1);
  await h.loadCalendar('America/New_York','2027-01-01');assert.equal(calls,2);
});

test('failed requests return an error and are retried, not cached',async()=>{
  let calls=0;const h=helper(async()=>{if(++calls===1)throw new Error('network');return {ok:true,text:async()=>fixture};});
  await h.socketNotificationReceived('DAILY_HOLIDAYS_REQUEST',payload);assert.equal(h.messages[0].payload.error,true);
  await h.socketNotificationReceived('DAILY_HOLIDAYS_REQUEST',payload);assert.equal(h.messages[1].payload.holidays[1][0],'New Year');
});

test('rejects HTTP failures and non-calendar or empty responses',async()=>{
  for(const response of [{ok:false,status:503},{ok:true,text:async()=>'<html>error</html>'},{ok:true,text:async()=>'BEGIN:VCALENDAR\r\nEND:VCALENDAR'}]) {
    const h=helper(async()=>response);await h.socketNotificationReceived('DAILY_HOLIDAYS_REQUEST',payload);assert.equal(h.messages[0].payload.error,true);
  }
});

test('concurrent requests share a fetch',async()=>{
  let calls=0;const h=helper(async()=>{calls++;return {ok:true,text:async()=>fixture};});
  await Promise.all([h.loadCalendar('America/New_York','2026-12-31'),h.loadCalendar('America/New_York','2026-12-31')]);assert.equal(calls,1);
});

test('frontend renders both lines as text and retains data on transient failure',()=>{
  let definition;
  vm.runInNewContext(fs.readFileSync(path.join(sourceDir,'MMM-DailyHolidays.js'),'utf8'),{
    Module:{register:(name,value)=>definition=value}, Date, Intl, setTimeout:()=>1,clearTimeout(){},
    document:{createElement:()=>({style:{},children:[],appendChild(child){this.children.push(child);}})}
  });
  const m=definition;m.config=m.defaults;m.translate=x=>x;m.updateDom=()=>{};m.start();m.dates=payload.dates;
  m.socketNotificationReceived('DAILY_HOLIDAYS_RESULT',{dates:payload.dates,holidays:[['<b>Candy</b>'],['New Year']]});
  let dom=m.getDom();assert.equal(dom.children[0].textContent,'TODAY: <b>Candy</b>');assert.equal(dom.children[1].textContent,'TOMORROW: New Year');
  m.socketNotificationReceived('DAILY_HOLIDAYS_RESULT',{dates:payload.dates,error:true});
  dom=m.getDom();assert.equal(dom.children[0].textContent,'TODAY: <b>Candy</b>');assert.match(dom.children[2].children[1].textContent,/retrying/);
  m.socketNotificationReceived('DAILY_HOLIDAYS_RESULT',{dates:['old','old'],holidays:[['wrong'],[]]});assert.equal(m.holidays[0][0],'<b>Candy</b>');
});
