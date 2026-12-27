import { marketMetrics, playerNameKey, validPlayerLine } from './player-markets.mjs';

const sideAndNumber=/\b(over|under|o|u|more than|less than)[\s:.(\[]*(\d{1,3}(?:[.,]\d+)?)(?![\d.,])/gi;
const unsupported=/\b(quarters?|halves|(?:1st|2nd|first|second) half|steals?|blocks?|turnovers?|3\s*-?\s*pointers?|three\s*-?\s*pointers?|pra)\b/i;
const statWords=/\b(points?|rebounds?|assists?|pts|rebs?|asts?)\b/gi;
const statAliases={point:'points',pts:'points',rebound:'rebounds',reb:'rebounds',rebs:'rebounds',assist:'assists',ast:'assists',asts:'assists'};
const underTypes=new Set(['under','u','less than']);

export function screenshotMarketRows(text, playerNames, fallbackStat='') {
  const players=new Map();
  for(const name of playerNames){
    const key=playerNameKey(name);
    if(key&&players.get(key)!==name)players.set(key,players.has(key)?null:name);
  }
  const selections=new Map();
  const fallback=Object.hasOwn(marketMetrics,fallbackStat)?fallbackStat:'';
  let stat=fallback, player=null;
  for(const rawRow of text.split(/\r?\n/)){
    const row=rawRow.trim();
    if(!row)continue;
    const key=' '+playerNameKey(row)+' ';
    const matched=[...players].filter(([name])=>key.includes(' '+name+' '));
    const stated=[...new Set([...row.matchAll(statWords)].map(([word])=>statAliases[word.toLowerCase()]??word.toLowerCase()))];
    const sides=[...row.matchAll(sideAndNumber)];
    if(unsupported.test(row)||stated.length>1||matched.length>1){
      stat='';
      player=null;
      continue;
    }
    if(stated.length===1){
      stat=stated[0];
      if(!matched.length&&!sides.length)player=null;
    }
    if(matched.length)player=matched[0][1];
    const prefix=(sides.length?row.slice(0,sides[0].index):row).trim();
    // An unidentified name or heading must not inherit another player's lines.
    if(!matched.length&&!stated.length&&/\p{L}/u.test(prefix)&&!/^total\s*[:(]?$/i.test(prefix))player=null;
    if(!player||!stat)continue;
    for(const [,side,number] of sides){
      const direction=underTypes.has(side.toLowerCase())?'under':'over';
      const line=Number(number.replace(',','.'));
      if(!validPlayerLine({name:player,metric:marketMetrics[stat],line,direction}))continue;
      const label=[player,stat,line].join(' | ');
      const options=selections.get(label)??new Set();
      options.add(direction);
      selections.set(label,options);
    }
  }
  return [...selections].map(([label,options])=>label+' | '+(options.size===2?'both':[...options][0]));
}

export function screenshotTextLines(blocks) {
  const words=(blocks??[]).flatMap(block=>block.paragraphs.flatMap(paragraph=>paragraph.lines.flatMap(line=>line.words)));
  const spans=words.filter(word=>word.text.trim()).map(({text,bbox})=>({
    text,x:bbox.x0,y:(bbox.y0+bbox.y1)/2,height:bbox.y1-bbox.y0
  })).sort((a,b)=>a.y-b.y);
  const rows=[];
  for(const word of spans){
    const row=rows.at(-1);
    if(row&&word.y-row.y<.55*Math.max(row.height,word.height)){
      row.words.push(word);
    }else{
      rows.push({y:word.y,height:word.height,words:[word]});
    }
  }
  return rows.map(row=>row.words.sort((a,b)=>a.x-b.x).map(word=>word.text).join(' ')).join('\n');
}

export function screenshotMarketDraft(recognized, names, fallbackStat='') {
  if(!recognized)return '';
  const rows=screenshotMarketRows(recognized.layout,names,fallbackStat);
  return (rows.length?rows:screenshotMarketRows(recognized.text,names,fallbackStat)).join('\n');
}
