import { parseLiveDetail } from './shared.mjs';

const ESPN = 'https://www.espn.com';
export const nbaSchedule = 'https://www.nba.com/schedule';
export const nbaFeed = 'https://cdn.nba.com/static/json/staticData/scheduleLeagueV2_1.json';
export const scoreboardUrl = (d) => ESPN + '/nba/scoreboard/_/date/' + d.replaceAll('-', '');
export const boxUrl = (id) => ESPN + '/nba/boxscore/_/gameId/' + id;
export const aliases = { NY:'NYK', SA:'SAS', GS:'GSW', NO:'NOP', WSH:'WAS', UTAH:'UTA', PHO:'PHX' };
const logoSlug = { NYK:'ny', SAS:'sa', GSW:'gs', NOP:'no', WAS:'wsh', UTA:'utah' };
export const codeFor = (code) => aliases[code] ?? code;
export function logoFor(code) {
  return 'https://a.espncdn.com/i/teamlogos/nba/500/' + (logoSlug[code] ?? code.toLowerCase()) + '.png';
}
export function parsePage(html) {
  const data = html.match(/window\[['"]__espnfitt__['"]\]\s*=\s*(\{[^]*?\})\s*;?\s*<\/script>/)?.[1];
  if (!data) throw new Error('ESPN page data unavailable');
  return JSON.parse(data).page.content;
}
export function parseScoreboard(html) {
  const events = parsePage(html).scoreboard?.evts;
  if (!Array.isArray(events)) throw new Error('Scoreboard missing');
  return events.filter((e) => e.date && e.competitors?.length === 2).map((e) => {
    const team = (t) => ({
      code: codeFor(t.abbrev), name: t.displayName, nickname: t.shortDisplayName,
      record: t.records?.find((r) => r.type === 'total')?.summary ?? null,
      score: typeof t.score === 'number' || /^\d+$/.test(t.score) ? Number(t.score) : null
    });
    const desc = e.status?.description ?? '';
    const status = /postpon|suspend/i.test(desc) ? 'postponed' : /cancel/i.test(desc) ? 'canceled' : e.completed || /^final/i.test(desc) ? 'final' : e.status?.state === 'in' ? 'live' : 'scheduled';
    const liveDetail = status === 'live' ? [e.status?.detail, e.status?.shortDetail, desc]
      .map(parseLiveDetail).find(parts => parts.length)?.join(' ') : undefined;
    return { id: e.id, espnId: e.id, time: e.date, status, liveDetail, home: team(e.competitors.find(t => t.isHome) ?? e.competitors[0]), away: team(e.competitors.find(t => !t.isHome) ?? e.competitors[1]), venue: e.vnue?.fullName ?? null, url: ESPN + e.link, source: 'ESPN scoreboard' };
  });
}
export function parseNbaSchedule(data) {
  const days = data.leagueSchedule?.gameDates;
  if (!Array.isArray(days)) throw new Error('NBA schedule missing');
  return days.flatMap(d => d.games ?? []).filter(g => g.gameId && g.gameDateTimeUTC && g.homeTeam?.teamTricode && g.awayTeam?.teamTricode).map(g => {
    const team = t => ({ code: t.teamTricode, name: t.teamCity + ' ' + t.teamName, nickname: t.teamName, record: t.wins + t.losses > 0 ? t.wins + '-' + t.losses : null, score: g.gameStatus > 1 ? t.score : null });
    const status = /postpon|suspend/i.test(g.gameStatusText) ? 'postponed' : /cancel/i.test(g.gameStatusText) ? 'canceled' : ({ 1:'scheduled', 2:'live', 3:'final' })[g.gameStatus] ?? 'scheduled';
    return { id: g.gameId, nbaId: g.gameId, time: g.gameDateTimeUTC, status, liveDetail: status === 'live' ? parseLiveDetail(g.gameStatusText).join(' ') || undefined : undefined, home: team(g.homeTeam), away: team(g.awayTeam), venue: g.arenaName, url: 'https://www.nba.com/game/' + g.gameId, source: 'NBA.com schedule' };
  });
}
export function parseBox(html) {
  const rows = parsePage(html).gamepackage?.bxscr;
  if (!Array.isArray(rows) || rows.length !== 2) throw new Error('Player box score unavailable');
  return rows.flatMap(team => team.stats?.flatMap(group => (group.athlts ?? []).flatMap(row => {
    if (!row.athlt?.id || !Array.isArray(row.stats) || !Array.isArray(group.keys)) return [];
    const get = (key) => row.stats[group.keys.indexOf(key)];
    const fields = ['minutes','points','rebounds','assists'].map(get);
    if (!fields.every(v => /^\d+(?::\d{2})?$/.test(v))) return [];
    const [minute, seconds = 0] = String(fields[0]).split(':').map(Number);
    const min = minute + seconds / 60;
    if (min <= 0) return [];
    const fga=Number(get('fieldGoalsMade-fieldGoalsAttempted')?.split('-')[1]);
    const fta=Number(get('freeThrowsMade-freeThrowsAttempted')?.split('-')[1]);
    const orb=Number(get('offensiveRebounds')), turnovers=Number(get('turnovers'));
    const possessionEstimate=[fga,fta,orb,turnovers].every(Number.isFinite)?fga+.44*fta-orb+turnovers:null;
    const count=key=>/^\d+$/.test(get(key))?Number(get(key)):null;
    const shooting=key=>/^\d+-\d+$/.test(get(key))?String(get(key)).split('-').map(Number):null;
    const advanced={stl:count('steals'),blk:count('blocks'),to:count('turnovers'),
      fg:shooting('fieldGoalsMade-fieldGoalsAttempted'),
      three:shooting('threePointFieldGoalsMade-threePointFieldGoalsAttempted'),
      ft:shooting('freeThrowsMade-freeThrowsAttempted')};
    return [{ id: row.athlt.id, name: row.athlt.dspNm, pos: row.athlt.pos, jersey:row.athlt.jersey,
      team: codeFor(team.tm.abbrev), min, pts: Number(fields[1]), reb: Number(fields[2]), ast: Number(fields[3]), possessionEstimate,advanced }];
  })) ?? []);
}
export function previewUrl(id){ return ESPN+'/nba/game/_/gameId/'+id; }
export function parsePreview(html){
 const p=parsePage(html).gamepackage;
 if(!p)throw new Error('Matchup preview unavailable');
 const injuries=Array.isArray(p.injrs?.injuries)?p.injrs.injuries.flatMap(t=>(t.injrs??[]).filter(x=>x.ath?.id && x.ath?.dspNm && x.status).map(x=>({
  id:x.ath.id,name:x.ath.dspNm,team:t.tm?.dspNm,status:x.displayDesc??x.status,statusCode:x.status,
  out:/^(out|ofs)$/i.test(x.status),reason:x.ath.injuryType??null
 }))):null;
 const series=(p.ssnSrs??[]).flatMap(x=>x.evts??[]).filter(g=>g.date&&g.status?.completed&&g.competitors?.length===2).flatMap(g=>{
   const team=(t)=>({ code:codeFor(t.abbrev), name:t.displayName,nickname:t.shortDisplayName,score:t.score!==undefined&&/^\d+$/.test(t.score)?Number(t.score):null });
   const a=g.competitors.find(t=>!t.isHome),h=g.competitors.find(t=>t.isHome);
   return a&&h?[{id:g.id,time:g.date,away:team(a),home:team(h),status:'final'}]:[];
 });
 return { injuries,series };
}
