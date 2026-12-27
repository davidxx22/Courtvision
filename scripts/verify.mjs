import { test } from 'node:test';
import assert from 'node:assert/strict';
import snapshot from '../lib/snapshot.json' with {type:'json'};
import { dateKey, nextSlateChange, slateDate, tipLabel, summary } from '../lib/shared.mjs';
import { analyze, settle, summarizeAdvanced } from '../lib/analysis.mjs';
import { board, sync } from '../lib/board.mjs';
import { playerAvailability } from '../lib/player-availability.mjs';

test('NBA Christmas games appear as December 26 in Manila',()=>{
  const slate=snapshot.days['20261225'];
  assert.equal(slate.length,5);
  assert.deepEqual(slate.map(g=>dateKey(g.time)),Array(5).fill('2026-12-26'));
  assert.deepEqual(slate.map(g=>tipLabel(g.time)),['1:00 AM','3:30 AM','6:00 AM','9:00 AM','11:30 AM']);
});

test('the default slate rolls once at 8 PM Manila time and stays selected through midnight',()=>{
  assert.equal(slateDate('2026-12-27T19:59:59+08:00'),'2026-12-27');
  assert.equal(slateDate('2026-12-27T12:00:00Z'),'2026-12-28');
  assert.equal(slateDate('2026-12-28T00:01:00+08:00'),'2026-12-28');
  assert.equal(slateDate('2026-12-31T20:00:00+08:00'),'2027-01-01');
  assert.equal(nextSlateChange('2026-12-27T19:59:59+08:00'),Date.parse('2026-12-27T12:00:00Z'));
  assert.equal(nextSlateChange('2026-12-27T20:00:00+08:00'),Date.parse('2026-12-28T12:00:00Z'));
});

test('forecasting uses pregame evidence for all five Christmas matchups',()=>{
  const games=Object.values(snapshot.days).flat();
  for(const game of snapshot.days['20261225']){
    const a=analyze(game,games,snapshot.boxes,snapshot.previews?.[game.id]);
    assert.ok(a.team?.probability>=50);
    assert.ok(a.player?.logs.length>=5);
    assert.ok(a.home.results.every(g=>Date.parse(g.time)<Date.parse(game.time)));
    assert.ok(a.player.logs.every(g=>Date.parse(g.time)<Date.parse(game.time)));
    assert.ok(!a.injuries?.some(p=>p.id===a.player.id && p.out));
  }
});

test('the calendar scores completed winners and a player points range independently',()=>{
  const entry={team:{code:'SAS',result:'pending'},player:{id:'a',team:'SAS',estimates:{pts:{low:18,high:23}},result:'pending'}};
  const game={status:'final',away:{code:'SAS',score:113},home:{code:'NYK',score:110}};
  settle(entry,{...game,status:'postponed'},[]);
  assert.equal(entry.team.result,'pending');
  settle(entry,game,[{id:'a',team:'SAS',pts:23}]);
  assert.deepEqual(summary(Array.from({length:5},()=>entry),'team'),{correct:5,incorrect:0,pending:0,total:5});
  assert.equal(entry.player.result,'correct');
  const absent={player:{...entry.player,result:'pending'}};
  settle(absent,game,[{id:'b',team:'SAS',pts:10}]);
  assert.equal(summary([absent],'player').total,0);
});

test('the Vercel phone preview serves saved results without enabling writes or notifications',async()=>{
  const prior=process.env.COURTVISION_SAVED_PREVIEW;
  process.env.COURTVISION_SAVED_PREVIEW='1';
  try {
    const slate=await board('2026-12-26');
    assert.equal(slate.previewMode,true);
    assert.equal(slate.games.length,5);
    assert.ok(slate.games.every(g=>g.status==='final'&&g.analysis.team&&g.analysis.player));
    assert.equal(slate.entries.length,5);
    assert.equal(summary(slate.entries,'team').correct,3);
    assert.equal(summary(slate.entries,'player').correct,3);
    assert.equal(slate.active,false);
    assert.equal(slate.canRefresh,false);
    assert.equal(slate.pushKey,null);
    assert.equal((await sync()).refreshed,false);
    const rollover=new Date('2026-12-27T20:00:00+08:00');
    const december28=await board(slateDate(rollover),rollover);
    const thunder=december28.games.find(g=>g.away.code==='OKC'&&g.home.code==='HOU');
    assert.ok(thunder.analysis.injuries.some(p=>p.name==='Shai Gilgeous-Alexander'&&playerAvailability(p)?.mark==='O'));
    const jabari=thunder.analysis.injuries.find(p=>p.name==='Jabari Smith Jr.');
    assert.equal(playerAvailability(jabari).mark,'P');
    assert.ok(jabari.sourceUrl?.includes('nba.com'));
    assert.ok(thunder.analysis.players.some(p=>p.team==='OKC'&&Number.isFinite(p.advanced.fg)));
    assert.ok(thunder.analysis.team&&thunder.analysis.player&&thunder.forecastUntracked);
    assert.equal(thunder.analysis.player.result,'pending');
    assert.notEqual(thunder.analysis.player.name,'Shai Gilgeous-Alexander');
    const afterTip=await board('2026-12-28',new Date('2026-12-28T04:31:00+08:00'));
    assert.equal(afterTip.games.find(g=>g.key===thunder.key).analysis.player,null);
  } finally {
    if(prior===undefined) delete process.env.COURTVISION_SAVED_PREVIEW;
    else process.env.COURTVISION_SAVED_PREVIEW=prior;
  }
});

test('availability badges distinguish explicit statuses and omit unreported players',()=>{
  assert.equal(playerAvailability({status:'Out'}).mark,'O');
  assert.equal(playerAvailability({status:'OFS'}).label,'Out for season');
  assert.equal(playerAvailability({statusCode:'P'}).mark,'P');
  assert.equal(playerAvailability({status:'Questionable'}).mark,'Q');
  assert.equal(playerAvailability({status:'GTD'}).label,'Game-time decision');
  assert.equal(playerAvailability(null),null);
});

test('shooting percentages use total attempts and missing stats stay unknown',()=>{
  const stats=summarizeAdvanced([
    {stl:1,blk:0,to:2,fg:[3,10],three:[1,3],ft:[0,0]},
    {stl:2,blk:1,to:1,fg:[2,2],three:[0,1],ft:[0,0]}
  ]);
  assert.equal(stats.fg,41.7);
  assert.equal(stats.threePct,25);
  assert.equal(stats.threeMade,.5);
  assert.equal(stats.ft,null);
  assert.equal(summarizeAdvanced([undefined,{stl:0}]).stl,null);
});
