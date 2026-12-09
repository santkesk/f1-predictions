const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const dataPath=fs.existsSync(path.join(root,'data/f1.json'))
 ? path.join(root,'data/f1.json') : path.join(root,'dist/data/f1.json');
const data=JSON.parse(fs.readFileSync(dataPath,'utf8'));
const team=id=>data.teams.find(t=>t.id===id);
test('constructor history totals agree with each era and overview',()=>{
 for(const t of data.teams){
  for(const n of [...Object.values(t.overviewStats),...Object.values(t.achievements),...t.drivers.flatMap(d=>Object.values(d.careerStats))])assert(Number.isInteger(n)&&n>=0,t.id);
  if(!t.history){assert.deepEqual(t.achievements,t.overviewStats);continue;}
  for(const [metric,current,...past] of t.history.rows.slice(1)){
   const total=past.at(-1);
   assert.equal(current,t.overviewStats[metric],t.id+' '+metric);
   assert.equal(total,current+past.slice(0,-1).reduce((a,b)=>a+b,0),t.id+' '+metric);
   assert.equal(total,t.achievements[metric],t.id+' '+metric);
  }
 }
});
test('former names do not double-count BMW or merge unrelated constructors',()=>{
 assert.equal(team('audi').achievements.Voitot,1);
 assert.equal(team('audi').overviewStats.Voitot,0);
 assert.equal(team('alpine').achievements.Voitot,50);
 assert.equal(team('redbull').overviewStats.Maailmanmestaruudet,6);
 assert.equal(team('mercedes').overviewStats.Maailmanmestaruudet,9);
 assert(team('racingbulls').history.columns.includes('RB'));
 assert.equal(team('redbull').history.rows[0][1],'2005–');
});
test('every driver and team has dated official source provenance',()=>{
 assert.match(data.statistics.checkedAt,/^\d{4}-\d{2}-\d{2}$/);
 const checked=new Date(data.statistics.checkedAt);
 assert.equal(checked.toISOString().slice(0,10),data.statistics.checkedAt);
 assert(checked.getUTCFullYear()>=data.referenceSeason-1,'Statistics verification predates the latest completed season');
 for(const t of data.teams){
  assert(t.statSources.length>0);
  for(const d of t.drivers)assert.equal(new URL(d.statsSource).hostname,'www.formula1.com');
 }
});
