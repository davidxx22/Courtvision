// The NBA report is more specific than ESPN's generic game-time designation for this matchup.
const reports={
 '401910195': {
  publishedAt:'2026-12-27T08:15:00Z',
  sourceUrl:'https://ak-static.cms.nba.com/referee/injury/Injury-Report_2026-12-27_03_15AM.pdf#page=1',
  player:{id:'4432639',name:'Jabari Smith Jr.',team:'Houston Rockets',status:'Probable',statusCode:'PROBABLE',out:false,reason:'Right ankle sprain'},
 }
};

export function applyOfficialAvailability(game, preview) {
 const official=reports[game.espnId];
 if(!official||Date.parse(official.publishedAt)>=Date.parse(game.time))return preview;
 const injuries=Array.isArray(preview?.injuries)?preview.injuries:[];
 const player=injuries.find(item=>String(item.id)===official.player.id);
 const precise=/^(out|ofs|available|active|probable|questionable|doubtful|o|a|p|q|d)$/i;
 if(player&&Date.parse(preview.at)>Date.parse(official.publishedAt)&&precise.test(player.statusCode??player.status))return preview;
 const result={...official.player,sourceUrl:official.sourceUrl,publishedAt:official.publishedAt};
 return {...preview,at:preview?.at??official.publishedAt,injuries:[...injuries.filter(item=>String(item.id)!==official.player.id),result]};
}
