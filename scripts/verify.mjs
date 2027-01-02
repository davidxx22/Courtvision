import { test } from 'node:test';
import assert from 'node:assert/strict';
import webpush from 'web-push';
import { backgroundEntries, backgroundDeviceToken, authorizeBackgroundPush } from '../lib/background-push.mjs';
import { sendFinishedProjections } from '../workflows/player-results.js';
import snapshot from '../lib/snapshot.json' with {type:'json'};
import savedPreview from '../lib/saved-preview.json' with {type:'json'};
import { dateKey, matchupKey, nextSlateChange, slateDate, tipLabel, summary } from '../lib/shared.mjs';
import { analyze, hitsStatLine, rankPlayerMarkets, settle, summarizeAdvanced } from '../lib/analysis.mjs';
import { parseNbaSchedule, parseScoreboard } from '../lib/sources.mjs';
import { board, sync } from '../lib/board.mjs';
import { GET as readResults } from '../app/api/results/route.js';
import { canProjectPlayer, playerAvailability } from '../lib/player-availability.mjs';
import { parseEnteredMarkets } from '../lib/player-markets.mjs';
import { screenshotMarketDraft, screenshotMarketReview, screenshotMarketRows, screenshotTextLayout } from '../lib/market-screenshot.mjs';
import { readOneXBetMarkets } from '../lib/one-x-bet.mjs';
import { gameAvailability } from '../lib/official-availability.mjs';
import { parseReportRows, reportReferences } from '../lib/nba-injury-feed.mjs';
import { applyFinals, watchGame, gameResultAlert, recordForecast, playerResultAlert } from '../lib/tracked-forecasts.mjs';

test('device forecasts survive refreshes and settle once against the originally tracked line',()=>{
  const ga=snapshot.days['20261225'][0];
  const game={...ga,key:matchupKey(ga),status:'scheduled'};
  const now=Date.parse(game.time)-1000;
  const team={code:game.home.code,name:game.home.nickname,result:'pending'};
  const player={id:'p1',name:'Example Player',team:game.home.code,result:'pending',
    stat:{metric:'ast',direction:'over',line:6.5},market:{method:'manual',checkedAt:now}};
  const recorded=recordForecast(recordForecast({},game,'team',team,now),game,'player',player,now);
  const reloaded=JSON.parse(JSON.stringify(recorded));
  const updated={...player,stat:{...player.stat,line:8.5}};
  assert.equal(recordForecast(reloaded,game,'player',updated,now),reloaded);
  assert.equal(recordForecast(reloaded,game,'player',updated,now+1000,true),reloaded);
  const final={...game,status:'final',away:{...game.away,score:99},home:{...game.home,score:101}};
  const response={key:game.key,game:final,box:null};
  const watched=watchGame(reloaded,game);
  const partial=applyFinals(watched,[response],now+10000);
  assert.equal(partial[game.key].gameSettledAt,now+10000);
  assert.equal(gameResultAlert(partial[game.key]).body,game.away.nickname+' lose to '+game.home.nickname+' (99 - 101)');
  assert.equal(partial[game.key].team.result,'correct');
  assert.equal(partial[game.key].player.result,'pending');
  const settled=applyFinals(partial,[{...response,box:[{id:'p1',team:player.team,ast:7}]}],now+20000);
  assert.equal(settled[game.key].player.result,'correct');
  assert.equal(settled[game.key].player.stat.line,6.5);
  assert.equal(playerResultAlert(settled[game.key]).body,'Example Player - Over 6.5 assists\nFinished with 7 assists');
  assert.equal(settled[game.key].team.settledAt,now+10000);
  const legacy={...settled[game.key],player:{...player,stat:undefined,estimates:{pts:{low:18,high:24}},actual:21,result:'correct',settledAt:now+20000}};
  const legacyAlert=playerResultAlert(legacy);
  assert.equal(legacyAlert.playerId,player.id);
  assert.equal(legacyAlert.icon,null);
  assert.equal(legacyAlert.line,'Projected 18–24 points');
  assert.equal(legacyAlert.actual,'Finished with 21 points');
  const reverse={...final,away:{nickname:'Celtics',score:121},home:{nickname:'Jazz',score:107}};
  assert.equal(gameResultAlert({...legacy,game:reverse}).body,'Jazz lose to Celtics (107 - 121)');
  assert.equal(gameResultAlert({...legacy,game:{...reverse,status:'canceled'}}),null);
  assert.equal(applyFinals(settled,[response],now+30000),settled);
  const gameOnly=applyFinals(watchGame({},game),[response],now+10000);
  assert.equal(gameResultAlert(gameOnly[game.key]).id,game.key+':game');
  assert.equal(applyFinals(gameOnly,[response],now+30000),gameOnly);
  assert.equal(watchGame({},final)[game.key],undefined);
});

test('the results endpoint returns a final score and a validated box for a tracked matchup',async()=>{
  const previous=process.env.COURTVISION_SAVED_PREVIEW;
  process.env.COURTVISION_SAVED_PREVIEW='1';
  try {
    const key='DEN-LAL-2026-12-24';
    const params=new URLSearchParams({date:'2026-12-24',game:key,box:key});
    const response=await readResults(new Request('http://localhost/api/results?'+params));
    const {finals}=await response.json();
    assert.equal(response.status,200);
    assert.equal(finals.length,1);
    assert.equal(finals[0].key,key);
    assert.equal(finals[0].game.status,'final');
    assert.equal(finals[0].game.away.score,132);
    assert.ok(finals[0].box.some(row=>row.team==='LAL'&&Number.isFinite(row.ast)));
  } finally {
    if(previous===undefined)delete process.env.COURTVISION_SAVED_PREVIEW;
    else process.env.COURTVISION_SAVED_PREVIEW=previous;
  }
});

test('live player box scores are opt-in and cannot settle a projection before the final',async()=>{
  const network=globalThis.fetch;
  const preview=process.env.COURTVISION_SAVED_PREVIEW;
  delete process.env.COURTVISION_SAVED_PREVIEW;
  const date='2026-12-28';
  const key='PHI-LAC-'+date;
  const started='2026-12-28T02:00:00Z';
  const makeTeam=(abbrev,isHome,score)=>({abbrev,isHome,score});
  const teams=[makeTeam('PHI',false,5),makeTeam('LAC',true,8)];
  const stats=(team,id,points,assists)=>({tm:{abbrev:team},stats:[{
    keys:['minutes','points','rebounds','assists'], athlts:[{athlt:{id},stats:['12',points,2,assists]}],
  }]});
  const respond=(content)=>new Response("window['__espnfitt__']="+JSON.stringify({page:{content}})+'</script>');
  const read=(live=false,box=true)=>readResults(new Request('http://localhost/api/results?'+new URLSearchParams({date,game:key,...(box?{box:key}:{}),...(live?{live:'1'}:{})})));
  let final=false;
  let unavailable=false;
  let boxRequests=0;
  globalThis.fetch=async url=>{
    if(String(url).includes('/scoreboard/'))return respond({scoreboard:{evts:[{
      id:'401999999',date:started,status:{state:final?'post':'in',description:final?'Final':'In progress'},competitors:teams,
    }]}});
    assert.ok(String(url).endsWith('/boxscore/_/gameId/401999999'));
    boxRequests++;
    if(unavailable)return new Response(null,{status:503});
    return respond({gamepackage:{bxscr:[stats('PHI','other',5,1),stats('LAC','harden',8,final?7:4)]}});
  };
  try {
    assert.deepEqual(await (await read()).json(),{finals:[]});
    assert.equal(boxRequests,0);
    const scoreOnly=await (await read(true,false)).json();
    assert.equal(scoreOnly.live[0].game.home.score,8);
    assert.equal(scoreOnly.live[0].box,null);
    assert.equal(boxRequests,0);
    const response=await read(true);
    assert.equal(response.headers.get('cache-control'),'no-store');
    const inProgress=await response.json();
    assert.deepEqual(inProgress.finals,[]);
    assert.equal(inProgress.live[0].game.status,'live');
    assert.deepEqual(inProgress.live[0].box.find(row=>row.id==='harden'),{id:'harden',team:'LAC',pts:8,reb:2,ast:4});
    unavailable=true;
    const delayed=await (await read(true)).json();
    assert.equal(delayed.live[0].box,null);
    assert.deepEqual(delayed.finals,[]);
    unavailable=false;
    final=true;
    const complete=await (await read(true)).json();
    assert.deepEqual(complete.live,[]);
    assert.equal(complete.finals[0].game.status,'final');
    assert.equal(complete.finals[0].box.find(row=>row.id==='harden').ast,7);
  } finally {
    globalThis.fetch=network;
    if(preview===undefined)delete process.env.COURTVISION_SAVED_PREVIEW;
    else process.env.COURTVISION_SAVED_PREVIEW=preview;
  }
});

test('background result alerts authenticate a device and send only a verified final result',async()=>{
  const network=globalThis.fetch,send=webpush.sendNotification;
  const environment={VAPID_PUBLIC_KEY:'public-key',VAPID_PRIVATE_KEY:'private-key',
    VAPID_SUBJECT:'mailto:test@example.com',COURTVISION_PUSH_SETUP_CODE:'test-setup-code'};
  const prior=Object.fromEntries(Object.keys(environment).map(key=>[key,process.env[key]]));
  Object.assign(process.env,environment);
  const subscription={endpoint:'https://web.push.apple.com/Q-test',keys:{auth:'test-auth',p256dh:'test-key'}};
  const messages=[];
  webpush.sendNotification=async (recipient,payload)=>messages.push({recipient,...JSON.parse(payload)});
  const date='2026-12-28',key='PHI-LAC-'+date;
  const time='2026-12-28T02:00:00Z';
  const gameOnly=backgroundEntries([{key,time,gameResult:true}],Date.parse(time)).get(date).get(key);
  const entry={key,date,gameResult:true,player:{id:'123',name:'Sample Player',team:'LAC',result:'pending',stat:{metric:'ast',line:6.5,direction:'over'}}};
  let final=false;
  const fitt=content=>new Response("window['__espnfitt__']="+JSON.stringify({page:{content}})+'</script>');
  globalThis.fetch=async url=>String(url).includes('/scoreboard/')
    ?fitt({scoreboard:{evts:[{id:'test',date:'2026-12-28T02:00:00Z',status:{state:final?'post':'in',description:final?'Final':'In progress'},
      competitors:[{abbrev:'PHI',isHome:false,score:5},{abbrev:'LAC',isHome:true,score:8}]}]}})
    :fitt({gamepackage:{bxscr:[['PHI','456',5,1],['LAC','123',8,7]].map(([abbrev,id,pts,ast])=>
      ({tm:{abbrev},stats:[{keys:['minutes','points','rebounds','assists'],athlts:[{athlt:{id},stats:[20,pts,2,ast]}]}]}))}});
  try{
    const token=backgroundDeviceToken(subscription);
    assert.equal(authorizeBackgroundPush(subscription,{token}),true);
    assert.equal(authorizeBackgroundPush({...subscription,endpoint:subscription.endpoint+'-other'},{token}),false);
    assert.equal(authorizeBackgroundPush(subscription,{code:'wrong'}),false);
    assert.deepEqual(await sendFinishedProjections(date,subscription,[entry]),{finished:[],unsubscribed:false});
    assert.equal(messages.length,0);
    final=true;
    assert.deepEqual(await sendFinishedProjections(date,subscription,[gameOnly]),{finished:[key+':game'],unsubscribed:false});
    assert.equal(messages.length,1);
    assert.equal(messages[0].title,'Final score');
    assert.equal(messages[0].body,'PHI lose to LAC (5 - 8)');
    assert.equal(messages[0].id,key+':game');
    messages.length=0;
    assert.deepEqual(await sendFinishedProjections(date,subscription,[entry]),{finished:[key+':game',key],unsubscribed:false});
    assert.equal(messages.length,2);
    messages.shift();
    assert.equal(messages[0].title,'Player Projection - Correct');
    assert.equal(messages[0].id,key+':player');
    assert.equal(messages[0].body,'Sample Player - Over 6.5 assists\nFinished with 7 assists');
  }finally{
    globalThis.fetch=network;webpush.sendNotification=send;
    for(const [key,value] of Object.entries(prior)){if(value===undefined)delete process.env[key];else process.env[key]=value;}
  }
});

test('live scoreboard details preserve period and clock in display order',()=>{
  const game={id:'live-game',date:'2026-12-26T01:00:00Z',
    competitors:[{abbrev:'BOS',isHome:true,score:40},{abbrev:'MIA',isHome:false,score:35}]};
  const statuses=[{detail:'10:27 - 1st'},{detail:'2nd - 7:03'},{detail:'4th - 0.6'},
    {detail:'End of 3rd'},{description:'Halftime'},{shortDetail:'0:18 - 2OT'},{detail:'In progress'}];
  const evts=statuses.map(status=>({...game,status:{state:'in',...status}}));
  const page="window['__espnfitt__']="+JSON.stringify({page:{content:{scoreboard:{evts}}}})+'</script>';
  assert.deepEqual(parseScoreboard(page).map(result=>result.liveDetail),
    ['1st 10:27','2nd 7:03','4th 0.6','End of 3rd','Halftime','2OT 0:18',undefined]);
  const nbaGame={gameId:'nba-game',gameDateTimeUTC:game.date,gameStatus:2,gameStatusText:'Q3 5:45',
    homeTeam:{teamTricode:'BOS'},awayTeam:{teamTricode:'MIA'}};
  assert.equal(parseNbaSchedule({leagueSchedule:{gameDates:[{games:[nbaGame]}]}})[0].liveDetail,'3rd 5:45');
});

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

test('team forecasting uses pregame evidence for all five Christmas matchups',()=>{
  const games=Object.values(snapshot.days).flat();
  for(const game of snapshot.days['20261225']){
    const a=analyze(game,games,snapshot.boxes,snapshot.previews?.[game.id]);
    assert.ok(a.team?.probability>=50);
    assert.ok(a.home.results.every(g=>Date.parse(g.time)<Date.parse(game.time)));
  }
});

test('player forecast requires a recent report and skips players with uncertain designations',()=>{
  const game=snapshot.days['20261225'][0];
  const games=Object.values(snapshot.days).flat();
  const preview=snapshot.previews[game.id];
  const now=Date.parse(game.time)-60000;
  const base=analyze(game,games,snapshot.boxes,preview);
  const lines=parseEnteredMarkets(base.players.map(p=>p.name+' | points | 15.5 | both').join('\n'),now);
  const forecast=(report)=>rankPlayerMarkets(game,analyze(game,games,snapshot.boxes,report),lines,now);
  const picked=forecast(preview);
  const reported=(status)=>({...preview,injuries:[...(preview.injuries??[]).filter(p=>String(p.id)!==String(picked.id)),{id:picked.id,status}]});
  for(const status of ['Out','OFS','Questionable','Doubtful','GTD','DTD','Unknown']){
    assert.notEqual(forecast(reported(status))?.id,picked.id);
  }
  assert.equal(forecast(reported('Probable')).id,picked.id);
  assert.equal(forecast(reported('Available')).id,picked.id);
  assert.equal(forecast({...preview,injuries:null}),null);
  assert.equal(forecast({...preview,at:new Date(Date.parse(game.time)-37*3600000).toISOString()}),null);
});

test('a listed player and side use the exact line and unlisted players cannot be selected',()=>{
  const games=Object.values(snapshot.days).flat();
  const game=snapshot.days['20261227'].find(g=>g.home.code==='MIA'&&g.away.code==='CHA');
  const detail=analyze(game,games,snapshot.boxes,savedPreview.previews[game.espnId??game.id]);
  const now=Date.parse(game.time)-60000;
  const market=parseEnteredMarkets('Naz Reid | rebounds | 8.5 | over',now);
  const pick=rankPlayerMarkets(game,detail,market,now);
  assert.equal(pick.name,'Naz Reid');
  assert.deepEqual([pick.stat.metric,pick.stat.line,pick.stat.direction],['reb',8.5,'over']);
  assert.equal(pick.stat.hits,pick.logs.filter(g=>hitsStatLine(g.reb,pick.stat)).length);
  assert.ok(pick.logs.every(g=>Date.parse(g.time)<now));
  assert.ok(canProjectPlayer(pick.id,detail.injuries));
  assert.equal(rankPlayerMarkets(game,detail,null,now),null);
  assert.equal(rankPlayerMarkets(game,detail,parseEnteredMarkets('Fred VanVleet | rebounds | 3.5 | under',now),now),null);
  assert.equal(rankPlayerMarkets(game,detail,{...market,checkedAt:now-16*60000},now),null);
  assert.equal(rankPlayerMarkets(game,detail,market,Date.parse(game.time)),null);
  assert.ok(parseEnteredMarkets('Naz Reid | rebounds | 8.25 | both',now).error);
});

test('screenshot import preserves listed numbers and sides and skips ambiguous player rows',()=>{
  const names=['Naz Reid','Jabari Smith Jr.','Fred VanVleet'];
  const text=`Player Rebounds
Naz Reid
Over (8.5) 1.90 Under (8.5) 1.86
Unlisted Player
Over (5.5) 1.92
Jabari Smith Jr.
O 6,5 1.93
Player Points + Assists
Fred VanVleet Under (18.5) 1.90`;
  assert.deepEqual(screenshotMarketRows(text,names),['Naz Reid | rebounds | 8.5 | both','Jabari Smith Jr. | rebounds | 6.5 | over']);
  assert.deepEqual(screenshotMarketRows('Naz Reid U (8.5) 1.86',names,'rebounds'),['Naz Reid | rebounds | 8.5 | under']);
  assert.deepEqual(screenshotMarketRows('Naz Reid U (8.5) 1.86',names),[]);
  assert.deepEqual(screenshotMarketRows('Rebounds\nNaz Reid Under 1.83',names),[]);
  assert.deepEqual(screenshotMarketRows('1st quarter rebounds\nNaz Reid Over (3.5)',names,'rebounds'),[]);
});

test('screenshot import combines text at the same height across columns',()=>{
  const word=(text,x0,y0)=>({text,bbox:{x0,y0,y1:y0+16}});
  const blocks=[{paragraphs:[{lines:[{words:[
    word('Rebounds',10,20),word('Reid',54,62),word('Naz',10,62),
    word('Under',230,64),word('(8.5)',290,63)
  ]}]}]}];
  const {layout:rows}=screenshotTextLayout(blocks);
  assert.equal(rows,'Rebounds\nNaz Reid Under (8.5)');
  assert.deepEqual(screenshotMarketRows(rows,['Naz Reid']),['Naz Reid | rebounds | 8.5 | under']);
});

test('points screenshots retain the chosen stat through tabs and read split decimal labels',()=>{
  const names=['Kevin Durant','Jalen Brunson'];
  const screenshot=`Player Points | Rebounds | Assists
K. Durant
Over
(24 . 5) 1.88
Under (24½) 1.92
Unlisted Player
Over (16.5) 1.88
Jalen Brunson O / U 27.5`;
  assert.deepEqual(screenshotMarketRows(screenshot,names,'points'),['Kevin Durant | points | 24.5 | both']);
  assert.deepEqual(screenshotMarketRows(screenshot,names),[]);
  assert.deepEqual(screenshotMarketRows('Player Points\nK. Durant Over (24.5)',['Kevin Durant','Kendrick Durant']),[]);
  assert.deepEqual(screenshotMarketRows('Player Points + Rebounds\nJalen Brunson Over (27.5)',names,'points'),[]);
  assert.deepEqual(screenshotMarketRows('Player Points\nJ. Brunson Less (27,5)',names),['Jalen Brunson | points | 27.5 | under']);
});

test('1xBet two-column points cards keep each side, wrapped line, and price separate',()=>{
  const names=['Kevin Durant','Kenrich Williams','Donovan Mitchell','Alex Sarr'];
  const columns=[
    'Kevin Durant TO Points 21.5\n1.79\nKenrich Williams TO Points\n12.5\n1.79\nDonovan Mitchell TO Points\n255\n1.79\nAlexandre Dam Sarr TO Points\n11.5\n1.707',
    'Kevin Durant TU Points 21.5\n1.79\nKenrich Williams TU Points\n12.5\n1.79\nDonovan Mitchell TU Points\n25.5\n1.79\nAlexandre Dam Sarr TU Points\n11.5\n1.883'
  ];
  const scan={columns,layout:'',text:''};
  assert.equal(screenshotMarketDraft(scan,names),[
    'Kevin Durant | points | 21.5 | both','Kenrich Williams | points | 12.5 | both',
    'Alex Sarr | points | 11.5 | both','Donovan Mitchell | points | 25.5 | under'
  ].join('\n'));
  const retry={...scan,columns:[columns[0].replace('255','25.5'),columns[1]]};
  assert.match(screenshotMarketDraft({...scan,retry},names),/Donovan Mitchell \| points \| 25\.5 \| both/);
  assert.deepEqual(screenshotMarketRows('Kevin Durant TO Points 21.5 Kevin Durant TU Points 24.5',names),
    ['Kevin Durant | points | 21.5 | over','Kevin Durant | points | 24.5 | under']);
});

test('two-column Over/Under screenshots retain section headings, wrapped numbers, and listed full names',()=>{
  const names=['Giannis Antetokounmpo','Bam Adebayo','Naz Reid','Brandon Miller'];
  const row=(left,right,index)=>[left,right].flatMap((text,column)=>text?[{
    text,bbox:{x0:20+column*400,x1:350+column*400,y0:index*25,y1:index*25+16}
  }]:[]);
  const words=[
    ['Total Rebounds',''],
    ['Giannis Antetokounmpo Over','Giannis Antetokounmpo Under'],
    ['10.5','10.5'],['1.67','2.07'],
    ['Edrice Adebayo Over 8.5','Edrice Adebayo Under 8.5'],
    ['Nazreon Reid Over 8.5','Nazreon Reid Under 8.5'],
    ['Total Assists',''],
    ['Giannis Antetokounmpo Over','Giannis Antetokounmpo Under'],
    ['4.5','4.5'],['1.6','2.2'],
    ['Brandon Miller Over 3.5','Brandon Miller Under 3.5']
  ].flatMap(([left,right],index)=>row(left,right,index));
  const scan=screenshotTextLayout([{paragraphs:[{lines:[{words}]}]}]);
  assert.deepEqual(screenshotMarketDraft(scan,names).split('\n'),[
    'Giannis Antetokounmpo | rebounds | 10.5 | both','Bam Adebayo | rebounds | 8.5 | both',
    'Naz Reid | rebounds | 8.5 | both','Giannis Antetokounmpo | assists | 4.5 | both',
    'Brandon Miller | assists | 3.5 | both'
  ]);
  const points=['TO','TU'].map(side=>'Giannis Antetokounmpo '+side+'\nPoints 26.5\n1.874');
  assert.deepEqual(screenshotMarketRows(points,names),['Giannis Antetokounmpo | points | 26.5 | both']);
});

test('screenshot import matches the bookmaker spelling of Jakob Poeltl to the roster',()=>{
  const columns=[
    'Total Rebounds\nJakob Poltl Over 7.5\n1.55',
    'Total Rebounds\nJakob Poltl Under 7.5\n2.3',
  ];
  assert.deepEqual(screenshotMarketRows(columns,['Jakob Poeltl']),['Jakob Poeltl | rebounds | 7.5 | both']);
  assert.deepEqual(screenshotMarketRows(columns,['RJ Barrett']),[]);
  assert.deepEqual(screenshotMarketRows(['Jakob Poltl TO Points 12.5','Jakob Poltl TU Points 12.5'],['Jakob Poeltl']),
    ['Jakob Poeltl | points | 12.5 | both']);
});

test('screenshot retry prefers matching over and under thresholds over duplicate OCR candidates',()=>{
  const name='Collin Murray-Boyles';
  const columns=[name+' TO Points\n15.5\n1.707',name+' TU Points\n16.5\n1.883'];
  const retry={columns:[columns[0],columns[1].replace('16.5','15.5')]};
  assert.equal(screenshotMarketDraft({columns,retry},[name]),name+' | points | 15.5 | both');
});

test('a wrapped line with an unclear price needs the same threshold on the other side',()=>{
  const name='Collin Murray-Boyles';
  const columns=['Total Rebounds\n'+name+' Over 6.5\n1.65','Total Rebounds\n'+name+' Under\n6.5\n21'];
  assert.deepEqual(screenshotMarketRows(columns,[name]),[name+' | rebounds | 6.5 | both']);
  assert.deepEqual(screenshotMarketRows([columns[0],columns[1].replace('6.5','8.5')],[name]),[name+' | rebounds | 6.5 | over']);
  assert.deepEqual(screenshotMarketRows(columns[1],[name]),[]);
});

test('a second scan recovers an extra player and flags unmatched names for review',()=>{
  const names=['RJ Barrett','Immanuel Quickley','Collin Murray-Boyles'];
  const screenshot={
    layout:'Total Rebounds\nRJ Barrett Over 5.5\nRJ Barrett Under 5.5\nColin Murray-Boyles Over 6.5\nColin Murray-Boyles Under 6.5',
    retry:{layout:'Total Rebounds\nRJ Barrett Over 8.5\nImmanuel Quickley Over 3.5'},
  };
  assert.deepEqual(screenshotMarketReview(screenshot,names),{
    rows:'RJ Barrett | rebounds | 5.5 | both\nImmanuel Quickley | rebounds | 3.5 | over',
    unmatched:['Colin Murray-Boyles'],
  });
  const onlyUnknown={layout:'Unknown Player TO Points 12.5'};
  assert.deepEqual(screenshotMarketReview(onlyUnknown,names),{rows:'',unmatched:['Unknown Player']});
});

test('screenshot drafts keep separate stats and their combined ranking uses every reviewed image',()=>{
  const game=snapshot.days['20261227'].find(g=>g.home.code==='MIA'&&g.away.code==='CHA');
  const games=Object.values(snapshot.days).flat();
  const detail=analyze(game,games,snapshot.boxes,savedPreview.previews[game.espnId??game.id]);
  const now=Date.parse(game.time)-60000;
  const names=detail.players.map(p=>p.name);
  const points=screenshotMarketDraft({layout:'Player Points\nNaz Reid Over (18.5)',text:''},names);
  const rebounds=screenshotMarketDraft({layout:'Player Rebounds\nNaz Reid Over (8.5)',text:''},names);
  const assists=screenshotMarketDraft({layout:'Naz Reid Under (8.5)',text:''},names,'assists');
  assert.deepEqual([points,rebounds,assists],[
    'Naz Reid | points | 18.5 | over','Naz Reid | rebounds | 8.5 | over','Naz Reid | assists | 8.5 | under'
  ]);
  const pick=rankPlayerMarkets(game,detail,parseEnteredMarkets([points,rebounds,assists].join('\n'),now),now);
  assert.equal(pick.stat.metric,'ast');
  assert.equal(pick.stat.direction,'under');
  assert.equal(pick.stat.line,8.5);
  assert.ok(pick.stat.probability>rankPlayerMarkets(game,detail,parseEnteredMarkets(rebounds,now),now).stat.probability);
});

test('the data feed maps only the matching NBA fixture and main 1xBet prop',async t=>{
  const previousKey=process.env.OPTICODDS_API_KEY;
  const previousPreview=process.env.COURTVISION_SAVED_PREVIEW;
  process.env.OPTICODDS_API_KEY='test-key';
  delete process.env.COURTVISION_SAVED_PREVIEW;
  const game=snapshot.days['20261227'].find(g=>g.home.code==='MIA'&&g.away.code==='CHA');
  const fixture={id:'cha-mia',status:'unplayed',start_date:game.time,home_competitors:[{abbreviation:'MIA'}],away_competitors:[{abbreviation:'CHA'}]};
  const line={sportsbook:'1xBet',is_main:true,player_id:'player-id',selection:'Naz Reid',market_id:'player_rebounds',selection_line:'over',points:8.5};
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    assert.equal(options.headers['X-Api-Key'],'test-key');
    assert.equal(url.hostname,'api.opticodds.com');
    if(url.pathname.endsWith('/fixtures')){
      assert.equal(url.searchParams.get('start_date_after'),'2026-12-27T16:00:00.000Z');
      return Response.json({data:[fixture]});
    }
    assert.equal(url.searchParams.get('sportsbook'),'1xBet');
    assert.equal(url.searchParams.get('fixture_id'),fixture.id);
    return Response.json({data:[{id:fixture.id,odds:[line,{...line,is_main:false,points:7.5},{...line,sportsbook:'Other',points:9.5}]}]});
  });
  try{
    const rows=await readOneXBetMarkets('2026-12-28',[game,{...game,away:{code:'CLE'}}]);
    assert.deepEqual(rows.get('CHA-MIA-2026-12-28').lines,[{name:'Naz Reid',metric:'reb',direction:'over',line:8.5}]);
    assert.equal(rows.get('CLE-MIA-2026-12-28'),undefined);
  }finally{
    if(previousKey===undefined)delete process.env.OPTICODDS_API_KEY;
    else process.env.OPTICODDS_API_KEY=previousKey;
    if(previousPreview!==undefined)process.env.COURTVISION_SAVED_PREVIEW=previousPreview;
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

test('the calendar grades the selected stat in the selected direction',()=>{
  const game={status:'final'};
  const player={id:'1',team:'SAS',result:'pending'};
  const under={player:{...player,stat:{metric:'ast',line:5.5,direction:'under'}}};
  const over={player:{...player,stat:{metric:'reb',line:8.5,direction:'over'}}};
  const final=[{id:1,team:'SAS',pts:27,ast:5,reb:8}];
  settle(under,game,final);
  settle(over,game,final);
  assert.equal(under.player.actual,5);
  assert.equal(under.player.result,'correct');
  assert.equal(over.player.actual,8);
  assert.equal(over.player.result,'incorrect');
  const equal={player:{...player,stat:{metric:'reb',line:8,direction:'over'}}};
  settle(equal,game,final);
  assert.equal(equal.player.result,'void');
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
    assert.ok(thunder.analysis.team&&thunder.forecastUntracked);
    assert.equal(december28.games.length,12);
    assert.ok(december28.games.every(g=>g.analysis.player===null));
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

test('NBA report timestamps respect Eastern time and exclude future editions',()=>{
  const file=(date,hour)=>'https://ak-static.cms.nba.com/referee/injury/Injury-Report_'+date+'_'+hour+'.pdf';
  const html=[file('2026-12-27','12_30PM'),file('2026-12-27','12_15PM'),file('2026-11-01','12_15AM')]
    .map(url=>'<a href="'+url+'">Report</a>').join('');
  const references=reportReferences(html,new Date('2026-12-27T17:20:00Z'));
  assert.deepEqual(references.map(report=>report.publishedAt),['2026-12-27T17:15:00.000Z','2026-11-01T04:15:00.000Z']);
});

test('official matchup statuses cross PDF pages and replace GTD only for the reported players',()=>{
  const row=(y,cells)=>Object.entries(cells).map(([x,str])=>({str,transform:[0,0,0,0,Number(x),y]}));
  const title=row(533,{289:'Injury Report: 12/27/26 12:15 PM'});
  const header=row(480,{23:'Game Date',119:'Game Time',200:'Matchup',264:'Team',425:'Player Name',585:'Current Status',666:'Reason'});
  const reportUrl='https://ak-static.cms.nba.com/referee/injury/Injury-Report_2026-12-27_12_15PM.pdf';
  const games=parseReportRows([
    [...title,...header,...row(49,{395:'Page 1 of 2'}),
     ...row(450,{24:'12/27/2026',201:'MIN@GSW',265:'Minnesota Timberwolves',667:'NOT YET SUBMITTED'}),
     ...row(420,{265:'Golden State Warriors',426:'Butler III, Jimmy',586:'Out',667:'ACL injury'})],
    [...title,...row(49,{395:'Page 2 of 2'}),
     ...row(500,{426:'Curry, Stephen',586:'Probable'}),
     ...row(507,{667:'Right elbow injury'}),...row(493,{667:'management'})]
  ],reportUrl);
  const game=snapshot.days['20261227'].find(g=>g.away.code==='MIN'&&g.home.code==='GSW');
  const player=(id,name,team)=>({id,name,team,status:'GTD'});
  const curry=player('curry','Stephen Curry','Golden State Warriors');
  const other=player('other','Different Player','Minnesota Timberwolves');
  const preview={at:'2026-12-27T17:25:00Z',injuries:[curry,other]};
  const report={publishedAt:'2026-12-27T17:15:00Z',games};
  const availability=gameAvailability(game,preview,[],report);
  const result=availability.injuries.find(row=>row.id==='curry');
  assert.equal(playerAvailability(result).mark,'P');
  assert.equal(result.sourceUrl,reportUrl+'#page=2');
  assert.equal(result.reason,'Right elbow injury management');
  assert.equal(playerAvailability(availability.injuries.find(row=>row.id==='other')).mark,'GTD');
  assert.ok(!canProjectPlayer('other',availability.injuries));
  assert.equal(gameAvailability(game,null,[],report).playerReportAvailable,false);
  const afterTip={...report,publishedAt:new Date(Date.parse(game.time)+60000).toISOString()};
  assert.equal(gameAvailability(game,preview,[],afterTip).injuries[0].status,'GTD');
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
