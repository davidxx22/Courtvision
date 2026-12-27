export const marketMetrics={points:'pts',rebounds:'reb',assists:'ast'};
export const oneXBetNbaUrl='https://1xbet.com/en/line/basketball/13589-nba';
export const marketMaxAge=15*60000;
export const playerMarketExpiry=(snapshot,game)=>Math.min(Date.parse(game.time),
  snapshot.checkedAt+(snapshot.method==='feed'?3*60000:marketMaxAge));

export function playerNameKey(name) {
  return String(name??'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase()
    .replaceAll(/[^\p{L}\p{N} ]/gu,'').trim().replace(/\s+(jr|sr|ii|iii|iv)$/,'').replaceAll(/\s+/g,' ');
}

export function validPlayerLine({name,metric,line,direction}) {
  return typeof name==='string'&&Boolean(playerNameKey(name))&&Object.values(marketMetrics).includes(metric)&&
    Number.isFinite(line)&&Number.isInteger(line*2)&&line>0&&line<=100&&['over','under'].includes(direction);
}

export function parseEnteredMarkets(text, checkedAt=Date.now()) {
  const rows=text.split(/\r?\n/).map(row=>row.trim()).filter(Boolean);
  if(!rows.length||rows.length>100) return {error:'Enter between 1 and 100 market lines.'};
  const lines=[];
  for(const [index,row] of rows.entries()){
    const [name,stat,number,side,...rest]=row.split('|').map(part=>part.trim());
    const metric=marketMetrics[stat?.toLowerCase()];
    const line=/^\d+(?:\.0|\.5)?$/.test(number??'')?Number(number):NaN;
    const direction=side?.toLowerCase();
    const sides=direction==='both'?['over','under']:[direction];
    const entries=sides.map(direction=>({name,metric,line,direction}));
    if(rest.length||!entries.every(validPlayerLine)){
      return {error:'Check line '+(index+1)+'. Use player | stat | line | over, under, or both.'};
    }
    lines.push(...entries);
  }
  return {source:'1xBet',method:'manual',checkedAt,lines};
}

export function currentPlayerMarkets(snapshot, game, now=Date.now()) {
  return snapshot?.source==='1xBet' && Number.isFinite(snapshot.checkedAt)&&
    snapshot.checkedAt<=now&&now<playerMarketExpiry(snapshot,game)&&
    game.status==='scheduled'&&Array.isArray(snapshot.lines);
}
