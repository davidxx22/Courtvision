import { marketMetrics, playerNameKey, validPlayerLine } from './player-markets.mjs';

const sideWord='(?:over|under|o|u|more(?: than)?|less(?: than)?)';
const numberToken=String.raw`\d{1,3}(?:[ \t]*[.,][ \t]*\d+|[ \t]*½)?|[.,]\d+`;
const sideAndNumber=new RegExp(String.raw`\b(${sideWord})\.?[ \t:(\[]*(${numberToken})(?!\d|[ \t]*[.,½])`,'gi');
const splitSideAndNumber=new RegExp(String.raw`\b(${sideWord})\.?[ \t]*\r?\n[ \t]*(?=[(\[]\s*\d)`,'gi');
const sideHeading=/\b(?:o\s*\/\s*u|over\s*\/\s*under)\b/gi;
const unsupported=/\b(quarters?|halves|(?:1st|2nd|first|second) half|steals?|blocks?|turnovers?|3\s*-?\s*pointers?|three\s*-?\s*pointers?|pra)\b/i;
const statWord='points?|rebounds?|assists?|pts|rebs?|asts?';
const statWords=new RegExp(String.raw`\b(${statWord})\b`,'gi');
const totalCard=new RegExp(String.raw`\b(t[o0u])\s+(${statWord})\b(?:[ \t:(\[]+(${numberToken})(?!\d|[ \t]*[.,½]))?`,'gi');
const overCardLabel=new RegExp(String.raw`\b(?:over\b|t[o0](?:\s+(?:${statWord})\b|$))`,'i');
const underCardLabel=new RegExp(String.raw`\b(?:under\b|tu(?:\s+(?:${statWord})\b|$))`,'i');
const trailingSide=new RegExp(String.raw`\b(${sideWord}|t[o0u])\.?$`,'i');
const wrappedNumber=new RegExp(String.raw`^(?:(${statWord})\s+)?[([]?(${numberToken})[)\]]?$`,'i');
const sectionHeading=new RegExp(String.raw`^(?:players?[.\s]+)?(?:total\s+)?(?:${statWord})[.:\s]*$`,'i');
const decimalPrice=/^\d{1,3}[.,]\d{1,3}$/;
const statAliases={point:'points',pts:'points',rebound:'rebounds',reb:'rebounds',rebs:'rebounds',assist:'assists',ast:'assists',asts:'assists'};
const underTypes=new Set(['under','u','tu','less','less than']);
const bookNameAliases={
  'alex sarr':['alexandre sarr','alexandre dam sarr'],
  'bam adebayo':['edrice adebayo','edrice femi adebayo'],
  'naz reid':['nazreon reid'],
  'jakob poeltl':['jakob poltl']
};
const marketStat=word=>statAliases[word.toLowerCase()]??word.toLowerCase();
const marketNumber=number=>Number(number.replace(/[ \t]/g,'').replace(',','.').replace('½','.5'));

export function screenshotMarketRows(text, playerNames, fallbackStat='') {
  const players=new Map();
  for(const name of playerNames){
    const key=playerNameKey(name);
    if(!key)continue;
    const [first,...rest]=key.split(' ');
    const surname=rest.join(' ');
    const aliases=surname?[key,first[0]+' '+surname,surname+' '+first[0]]:[key];
    for(const alias of [...aliases,...(bookNameAliases[key]??[])]){
      const names=players.get(alias)??new Set();
      names.add(name);
      players.set(alias,names);
    }
  }
  const selections=new Map();
  const unconfirmedWraps=[];
  const fallback=Object.hasOwn(marketMetrics,fallbackStat)?fallbackStat:'';
  function add(name,stat,number,direction){
    const line=marketNumber(number);
    if(!validPlayerLine({name,metric:marketMetrics[stat],line,direction}))return;
    const label=[name,stat,line].join(' | ');
    const options=selections.get(label)??new Set();
    options.add(direction);
    selections.set(label,options);
  }
  const sections=Array.isArray(text)?text:[text];
  const rows=sections.flatMap((section,index)=>[
    ...(index?[null]:[]),
    ...section.replaceAll(splitSideAndNumber,'$1 ').split(/\r?\n/).map(row=>row.trim()).filter(Boolean)
  ]);
  let stat=fallback, player=null, wrapped=null;
  for(const [index,row] of rows.entries()){
    if(row===null){
      stat=fallback;
      player=null;
      wrapped=null;
      continue;
    }
    if(wrapped){
      const [,explicit,number]=row.match(wrappedNumber)??[];
      if(number){
        const metric=explicit?marketStat(explicit):wrapped.stat;
        const price=rows[index+1]??'';
        if(decimalPrice.test(price))add(wrapped.player,metric,number,wrapped.direction);
        else if(/^\d{1,3}$/.test(price))unconfirmedWraps.push([wrapped.player,metric,number,wrapped.direction]);
      }
      wrapped=null;
    }
    const key=' '+playerNameKey(row)+' ';
    const matched=players.has(key.trim())?players.get(key.trim()):
      new Set([...players].filter(([alias])=>key.includes(' '+alias+' ')).flatMap(([,names])=>[...names]));
    const stated=[...new Set([...row.matchAll(statWords)].map(([word])=>marketStat(word)))];
    const sides=[...row.replaceAll(sideHeading,heading=>' '.repeat(heading.length)).matchAll(sideAndNumber)];
    const statTabs=stated.length>1&&!row.replaceAll(statWords,'').replace(/\bplayers?\b/gi,'').replace(/[\s|·•,–-]/g,'');
    if(statTabs){player=null;continue;}
    if(unsupported.test(row)||stated.length>1||matched.size>1){
      stat='';
      player=null;
      continue;
    }
    if(stated.length===1){
      stat=stated[0];
      if(!matched.size&&!sides.length)player=null;
    }
    if(matched.size)player=[...matched][0];
    const prefix=(sides.length?row.slice(0,sides[0].index):row).trim();
    // An unidentified name or heading must not inherit another player's lines.
    if(!matched.size&&!stated.length&&/\p{L}/u.test(prefix)&&!/^total\s*[:(]?$/i.test(prefix))player=null;
    if(!player)continue;
    for(const [,side,number] of sides){
      const direction=underTypes.has(side.toLowerCase())?'under':'over';
      add(player,stat,number,direction);
    }
    for(const card of row.matchAll(totalCard)){
      const [label,side,cardStat,number]=card;
      const direction=side.toLowerCase()==='tu'?'under':'over';
      if(number)add(player,marketStat(cardStat),number,direction);
      // The wrapped card displays its benchmark on the next row and price below it.
      else if(!row.slice(card.index+label.length).trim())wrapped={player,stat:marketStat(cardStat),direction};
    }
    const finalSide=row.match(trailingSide)?.[1];
    if(finalSide&&matched.size===1){
      wrapped={player,stat,direction:underTypes.has(finalSide.toLowerCase())?'under':'over'};
    }
  }
  // OCR sometimes drops the decimal in a price. Confirm the benchmark against the other side.
  for(const [name,stat,number,direction] of unconfirmedWraps){
    const line=marketNumber(number);
    const existing=selections.get([name,stat,line].join(' | '));
    if(existing?.has(direction==='over'?'under':'over'))add(name,stat,number,direction);
  }
  return [...selections].map(([label,options])=>label+' | '+(options.size===2?'both':[...options][0]));
}

export function screenshotTextLayout(blocks) {
  const words=(blocks??[]).flatMap(block=>block.paragraphs.flatMap(paragraph=>paragraph.lines.flatMap(line=>line.words)));
  const spans=words.filter(word=>word.text.trim()).map(({text,bbox})=>({
    text,x:bbox.x0,right:bbox.x1??bbox.x0,y:(bbox.y0+bbox.y1)/2,height:bbox.y1-bbox.y0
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
  const lines=rows.map(row=>row.words.sort((a,b)=>a.x-b.x));
  const text=words=>words.map(word=>word.text).join(' ');
  const layout=lines.map(text).join('\n');
  if(!spans.length)return {layout,columns:[]};
  const midpoint=(Math.min(...spans.map(word=>word.x))+Math.max(...spans.map(word=>word.right)))/2;
  const halves=lines.map(line=>[
    text(line.filter(word=>(word.x+word.right)/2<midpoint)),
    text(line.filter(word=>(word.x+word.right)/2>=midpoint))
  ]);
  const namedCard=(half,label)=>half.search(label)>0;
  const hasPairedCards=halves.some(([left,right])=>namedCard(left,overCardLabel)&&namedCard(right,underCardLabel));
  const columns=hasPairedCards?[0,1].map(side=>halves
    .map(([left,right])=>sectionHeading.test(left)?left:side===0?left:right).filter(Boolean).join('\n')):[];
  return {layout,columns};
}

function draftRows(recognized,names,fallbackStat){
  const columnRows=recognized.columns?.length?screenshotMarketRows(recognized.columns,names,fallbackStat):[];
  const rows=columnRows.length?columnRows:screenshotMarketRows(recognized.layout,names,fallbackStat);
  return rows.length?rows:screenshotMarketRows(recognized.text,names,fallbackStat);
}

export function screenshotMarketDraft(recognized, names, fallbackStat='') {
  if(!recognized)return '';
  const rows=draftRows(recognized,names,fallbackStat);
  const retry=recognized.retry?draftRows(recognized.retry,names,fallbackStat):[];
  const quality=lines=>{
    const sides=new Set();
    let pairs=0;
    for(const row of lines){
      const [name,stat,,side]=row.split(' | ');
      if(side==='both')pairs++;
      if(side!=='under')sides.add(name+' | '+stat+' | over');
      if(side!=='over')sides.add(name+' | '+stat+' | under');
    }
    return [sides.size,pairs];
  };
  const [originalSides,originalPairs]=quality(rows);
  const [retrySides,retryPairs]=quality(retry);
  return (retrySides>originalSides||(retrySides===originalSides&&retryPairs>originalPairs)?retry:rows).join('\n');
}
