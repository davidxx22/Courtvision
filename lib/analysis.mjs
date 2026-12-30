import { average, round, signed } from './shared.mjs';
import { canProjectPlayer } from './player-availability.mjs';
import { gameAvailability } from './official-availability.mjs';
import { currentPlayerMarkets, playerNameKey, validPlayerLine } from './player-markets.mjs';
export const metrics = { pts: 'Points', reb: 'Rebounds', ast: 'Assists', min: 'Minutes' };
export const hitsStatLine=(value,stat)=>stat.direction==='under'?value<stat.line:value>stat.line;
const hasScores = (g) => g.status === 'final' && Number.isFinite(g.home.score) && Number.isFinite(g.away.score);
const involved = (g, code) => [g.home.code, g.away.code].includes(code);
const points = (g, code) => g.home.code === code ? g.home.score : g.away.score;
const opponent = (g, code) => g.home.code === code ? g.away.code : g.home.code;
const validBefore = (all, before) => all.filter(g => hasScores(g) && Date.parse(g.time) < before).sort((a,b) => Date.parse(b.time)-Date.parse(a.time));
const recentTeam = (finals, code) => finals.filter(g => involved(g,code)).slice(0,7);
function form(games, code, tip, boxes={}) {
  const results = games.map(g => ({ id:g.id, time:g.time, opponent:opponent(g,code), score:points(g,code), allowed:points(g,opponent(g,code)) }));
  const wins = results.filter(g => g.score > g.allowed).length;
  const scored = average(results.map(g=>g.score));
  const allowed = average(results.map(g=>g.allowed));
  const rest = results[0] ? Math.max(0,Math.floor((tip - Date.parse(results[0].time))/86400000)-1) : null;
  const efficiencies=games.flatMap(g=>{
    const box=boxes[g.espnId??g.id]??[];
    if(!box.length||!box.every(p=>Number.isFinite(p.possessionEstimate))) return [];
    const possessions=box.reduce((n,p)=>n+p.possessionEstimate,0)/2;
    return possessions>60 ? [{off:100*points(g,code)/possessions,def:100*points(g,opponent(g,code))/possessions}] : [];
  });
  const rating=efficiencies.length>=5?{off:round(average(efficiencies.map(x=>x.off))),def:round(average(efficiencies.map(x=>x.def))),games:efficiencies.length}:null;
  return {code, results, wins, losses:results.length-wins, scored:round(scored), allowed:round(allowed), differential:round(scored-allowed), rest,rating};
}
export function summarizeAdvanced(samples) {
  const completeCount=(key)=>{
    const values=samples.map(sample=>sample?.[key]);
    return values.length&&values.every(Number.isFinite)?round(average(values)):null;
  };
  const shooting=(key)=>{
    const pairs=samples.map(sample=>sample?.[key]);
    if(!pairs.length||!pairs.every(pair=>Array.isArray(pair)&&pair.length===2&&pair.every(Number.isFinite))) return null;
    return pairs.reduce(([made,attempted],pair)=>[made+pair[0],attempted+pair[1]],[0,0]);
  };
  const pct=pair=>pair?.[1]>0?round(100*pair[0]/pair[1]):null;
  const three=shooting('three');
  return {stl:completeCount('stl'),blk:completeCount('blk'),to:completeCount('to'),
    fg:pct(shooting('fg')),threePct:pct(three),threeMade:three?round(three[0]/samples.length):null,ft:pct(shooting('ft'))};
}
function playerRows(games, code, boxes) {
  const players = new Map();
  for(const g of games) for(const p of (boxes[g.espnId ?? g.id] ?? [])) {
    if (p.team !== code) continue;
    const row = players.get(p.id) ?? {id:p.id, name:p.name, team:code, pos:p.pos, jersey:p.jersey, logs:[], samples:[]};
    row.jersey??=p.jersey;
    row.logs.push({ id:g.id, time:g.time, opponent:opponent(g,code), pts:p.pts, reb:p.reb, ast:p.ast, min:p.min });
    row.samples.push(p.advanced);
    players.set(p.id,row);
  }
  const rows = [...players.values()];
  for(const row of rows) {
    for(const key of Object.keys(metrics)) row[key] = round(average(row.logs.map(g=>g[key])));
    row.advanced=summarizeAdvanced(row.samples);
    delete row.samples;
  }
  return rows.sort((a,b) => b.min-a.min);
}
export function analyze(game, all, boxes, preview, nbaReport) {
  const tip = Date.parse(game.time);
  const finals = validBefore(all, tip);
  const awayGames = recentTeam(finals,game.away.code), homeGames = recentTeam(finals,game.home.code);
  const away = form(awayGames,game.away.code,tip,boxes), home = form(homeGames,game.home.code,tip,boxes);
  const direct = validBefore([...new Map([...(preview?.series??[]),...finals].map(g=>[g.espnId??g.id,g])).values()],tip)
    .filter(g => involved(g,away.code) && involved(g,home.code)).slice(0,7);
  const h2h = form(direct,home.code,tip).results;
  const awayPlayers = playerRows(awayGames,away.code,boxes), homePlayers = playerRows(homeGames,home.code,boxes);
  let team = null;
  if (Math.min(home.results.length,away.results.length) >= 5) {
    const season = (team) => {
      const [wins,losses] = (team.record ?? '').split('-').map(Number);
      if (!(wins+losses>0)) return {rate:.5,label:'record unavailable, 50% used'};
      const rate=wins/(wins+losses);
      return {rate,label:wins+'–'+losses+' ('+Math.round(rate*100)+'% wins)'};
    };
    const homeSeason=season(game.home), awaySeason=season(game.away);
    const directMargin = average(h2h.map(g=>g.score-g.allowed));
    const rest = Math.max(-2,Math.min(2,home.rest-away.rest)) * .7;
    const strength=home.rating&&away.rating
      ? .65*(home.differential-away.differential)+.35*((home.rating.off-home.rating.def)-(away.rating.off-away.rating.def))
      : home.differential-away.differential;
    const margin = .55*strength + 9*(homeSeason.rate-awaySeason.rate) + 2 + .12*directMargin*Math.min(h2h.length/3,1) + rest;
    const homeProb = Math.min(.88,Math.max(.12,1/(1+Math.exp(-margin/9))));
    const winner = margin >= 0 ? game.home : game.away;
    team = { code:winner.code, name:winner.nickname, probability:Math.round((margin >= 0 ? homeProb : 1-homeProb)*100),
      why: [
        'Recent scoring margin · '+game.away.nickname+' '+signed(away.differential)+' over '+away.results.length+' games, '+game.home.nickname+' '+signed(home.differential)+' over '+home.results.length+' games.',
        'Season record · '+game.away.nickname+' '+awaySeason.label+' and '+game.home.nickname+' '+homeSeason.label+'.',
        home.rating&&away.rating ? 'Net rating per 100 possessions · '+game.away.nickname+' '+signed(away.rating.off-away.rating.def)+' ('+away.rating.games+' games), '+game.home.nickname+' '+signed(home.rating.off-home.rating.def)+' ('+home.rating.games+' games).' : 'Team efficiency · Used scoring margins because five complete box scores per team were unavailable.',
        'Home court · '+game.home.nickname+' receive a two-point adjustment in the model.',
        'Rest · '+game.away.nickname+' '+away.rest+' days, '+game.home.nickname+' '+home.rest+' days since their last games. The model caps the rest difference at two days.',
        h2h.length ? 'Head to head · '+game.home.nickname+' averaged '+signed(round(directMargin))+' points of scoring margin over '+h2h.length+' verified '+(h2h.length===1?'meeting':'meetings')+'. These results receive limited weight.' : 'Head to head · No verified meetings in the current data window.'
      ]};
  }
  const players=[...awayPlayers,...homePlayers];
  return { team, home, away, h2h, players, ...gameAvailability(game,preview,players,nbaReport) };
}

export function rankPlayerMarkets(game, detail, snapshot, now) {
  if(!detail.playerReportAvailable||!currentPlayerMarkets(snapshot,game,now))return null;
  const {source,method,checkedAt,lines}=snapshot;
  const {home,away,injuries,players}=detail;
  const candidates=lines.flatMap(market=>{
    if(!validPlayerLine(market))return [];
    const {name,metric,line,direction}=market;
    const matches=players.filter(p=>playerNameKey(p.name)===playerNameKey(name));
    if(matches.length!==1)return [];
    const [player]=matches;
    const isHome=player.team===home.code;
    const lastGame=(isHome?home:away).results[0]?.id;
    if(!canProjectPlayer(player.id,injuries)||player.min<20||player.logs[0]?.id!==lastGame)return [];
    const logs=player.logs.filter(g=>Number.isFinite(g[metric]));
    if(logs.length<5)return [];
    const opponent=isHome?away.code:home.code;
    const vs=logs.filter(g=>g.opponent===opponent);
    const stat={metric,direction,line};
    const hits=logs.filter(g=>hitsStatLine(g[metric],stat)).length;
    const vsHits=vs.filter(g=>hitsStatLine(g[metric],stat)).length;
    // Weight opponent appearances lightly and moderate short streaks with a neutral prior.
    const score=(hits+.25*vsHits+2)/(logs.length+.25*vs.length+4);
    const mean=average(logs.map(g=>g[metric]));
    const center=vs.length ? .85*mean+.15*average(vs.map(g=>g[metric])) : mean;
    return [{...player,logs,opponent,vsCount:vs.length,stat:{...stat,hits,center:round(center),probability:Math.round(score*100)},
      market:{source,method,checkedAt},score,result:'pending'}];
  });
  const strongest=candidates.sort((a,b)=>b.score-a.score||b.min-a.min)[0];
  if(!strongest)return null;
  const {score,...selection}=strongest;
  return selection;
}
export function settle(entry, game, box) {
  if (!game || game.status !== 'final') {
    if(game?.status === 'canceled') for(const item of [entry.team, entry.player]) if(item) item.result='void';
    return;
  }
  if(entry.team?.result === 'pending' && hasScores(game) && game.home.score !== game.away.score) {
    const winner=game.home.score>game.away.score ? game.home.code : game.away.code;
    Object.assign(entry.team,{ result:entry.team.code===winner?'correct':'incorrect', actual:winner });
  }
  if(entry.player?.result === 'pending' && box?.length) {
    const {id,team,stat,estimates}=entry.player;
    const p=box.find(p=>String(p.id)===String(id)&&p.team===team);
    const actual=p?.[stat?.metric??'pts'];
    if(!p){Object.assign(entry.player,{actual:null,result:'void'});return;}
    if(!Number.isFinite(actual)) return;
    const correct=stat?hitsStatLine(actual,stat):actual>=estimates.pts.low&&actual<=estimates.pts.high;
    Object.assign(entry.player,{actual,result:stat?.line===actual?'void':correct?'correct':'incorrect'});
  }
}
