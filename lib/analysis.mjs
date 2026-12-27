import { average, round, signed } from './shared.mjs';
import { playerAvailability } from './player-availability.mjs';
import { applyOfficialAvailability } from './official-availability.mjs';
export const metrics = { pts: 'Points', reb: 'Rebounds', ast: 'Assists', min: 'Minutes' };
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
export function analyze(game, all, boxes, preview) {
  preview=applyOfficialAvailability(game,preview);
  const tip = Date.parse(game.time);
  const finals = validBefore(all, tip);
  const awayGames = recentTeam(finals,game.away.code), homeGames = recentTeam(finals,game.home.code);
  const away = form(awayGames,game.away.code,tip,boxes), home = form(homeGames,game.home.code,tip,boxes);
  const direct = validBefore([...new Map([...(preview?.series??[]),...finals].map(g=>[g.espnId??g.id,g])).values()],tip)
    .filter(g => involved(g,away.code) && involved(g,home.code)).slice(0,7);
  const h2h = form(direct,home.code,tip).results;
  const awayPlayers = playerRows(awayGames,away.code,boxes), homePlayers = playerRows(homeGames,home.code,boxes);
  let team = null, player = null;
  if (Math.min(home.results.length,away.results.length) >= 5) {
    const rec = (t) => { const [w,l] = (t.record ?? '').split('-').map(Number); return w+l > 0 ? w/(w+l) : .5; };
    const directMargin = average(h2h.map(g=>g.score-g.allowed));
    const rest = Math.max(-2,Math.min(2,home.rest-away.rest)) * .7;
    const strength=home.rating&&away.rating
      ? .65*(home.differential-away.differential)+.35*((home.rating.off-home.rating.def)-(away.rating.off-away.rating.def))
      : home.differential-away.differential;
    const margin = .55*strength + 9*(rec(game.home)-rec(game.away)) + 2 + .12*directMargin*Math.min(h2h.length/3,1) + rest;
    const homeProb = Math.min(.88,Math.max(.12,1/(1+Math.exp(-margin/9))));
    const winner = margin >= 0 ? game.home : game.away;
    const lead = margin >= 0 ? home : away, other = margin >= 0 ? away : home;
    team = { code:winner.code, name:winner.nickname, probability:Math.round((margin >= 0 ? homeProb : 1-homeProb)*100),
      why: [
        winner.nickname + ' have a ' + signed(lead.differential) + ' average scoring margin over ' + lead.results.length + ' games. ' + (margin >= 0 ? game.away.nickname : game.home.nickname) + ' are at ' + signed(other.differential) + ' over ' + other.results.length + '.',
        game.home.nickname + ' have home court. Estimated rest since each team’s last game is ' + home.rest + ' days at home and ' + away.rest + ' on the road.',
        h2h.length ? h2h.length + ' verified head-to-head game' + (h2h.length === 1 ? ' was' : 's were') + ' available and received limited weight.' : 'Head-to-head results are unavailable in the current data window.',
        home.rating&&away.rating ? 'Estimated points per 100 possessions were included for both teams.' : 'The model used raw scoring margins because five complete box scores per team were unavailable.'
      ]};
  }
  const usableReport = preview?.at && Date.parse(preview.at)<=tip && tip-Date.parse(preview.at)<36*3600000;
  const injuries = usableReport ? preview.injuries : null;
  const out = new Set((injuries??[]).filter(p=>playerAvailability(p)?.tone==='out').map(p=>String(p.id)));
  const focus = [...homePlayers,...awayPlayers].filter(p=>!out.has(String(p.id)) && p.logs.length>=5 && p.min>=20 &&
    p.logs[0]?.id === (p.team === home.code ? homeGames[0]?.id : awayGames[0]?.id))
    .sort((a,b)=>b.min-a.min || b.logs.length-a.logs.length)[0];
  if (focus) {
    const opp = focus.team === home.code ? away.code : home.code;
    const vs = focus.logs.filter(g=>g.opponent===opp);
    const estimates = {};
    for(const key of ['pts','reb','ast']) {
      const values = focus.logs.map(g=>g[key]);
      const mean = average(values), sd = Math.sqrt(average(values.map(x=>(x-mean)**2)));
      const center = vs.length ? .85*mean + .15*average(vs.map(g=>g[key])) : mean;
      const spread = Math.max(key === 'pts' ? 3 : 1, sd);
      estimates[key] = { center:round(center), low:Math.max(0,Math.floor(center-spread)), high:Math.ceil(center+spread) };
    }
    player = { ...focus, opponent:opp, estimates, vsCount:vs.length, why:focus.name + ' averaged ' + focus.min + ' minutes over ' + focus.logs.length + ' verified appearances and had the highest average minutes among eligible players in this matchup. ' + (vs.length ? vs.length + ' recent appearance' + (vs.length === 1 ? '' : 's') + ' against ' + opp + ' informed the projection.' : 'Opponent-specific player history was unavailable in this sample.') };
  }
  return { team, player, home, away, h2h, players:[...awayPlayers,...homePlayers], injuries, injuryAt:injuries ? preview.at : null };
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
    const p=box.find(p=>p.id===entry.player.id && p.team===entry.player.team);
    const { low,high }=entry.player.estimates.pts;
    Object.assign(entry.player,{ actual:p?.pts ?? null, result:p ? (p.pts>=low && p.pts<=high?'correct':'incorrect') : 'void' });
  }
}
