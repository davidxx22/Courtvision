import { test } from 'node:test';
import assert from 'node:assert/strict';
import snapshot from '../lib/snapshot.json' with {type:'json'};
import { dateKey, tipLabel, summary } from '../lib/shared.mjs';
import { analyze, settle } from '../lib/analysis.mjs';
import { board, sync } from '../lib/board.mjs';

test('NBA Christmas games appear as December 26 in Manila',()=>{
  const slate=snapshot.days['20261225'];
  assert.equal(slate.length,5);
  assert.deepEqual(slate.map(g=>dateKey(g.time)),Array(5).fill('2026-12-26'));
  assert.deepEqual(slate.map(g=>tipLabel(g.time)),['1:00 AM','3:30 AM','6:00 AM','9:00 AM','11:30 AM']);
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
  } finally {
    if(prior===undefined) delete process.env.COURTVISION_SAVED_PREVIEW;
    else process.env.COURTVISION_SAVED_PREVIEW=prior;
  }
});
