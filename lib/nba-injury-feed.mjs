import { getDocumentProxy } from 'unpdf';
import { nbaInjuryUrl } from './official-availability.mjs';
const eastern=new Intl.DateTimeFormat('en-CA',{
  timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit',
  hour:'2-digit',minute:'2-digit',hourCycle:'h23'
});
const reportLinks=/<a\b[^>]*\bhref="(https:\/\/ak-static\.cms\.nba\.com\/referee\/injury\/Injury-Report_(\d{4}-\d{2}-\d{2})_(\d{2})_(\d{2})(AM|PM)\.pdf)"/gi;
const allowedStatus=new Set(['Available','Probable','Questionable','Doubtful','Out']);
const columnLabels=['Game Date','Game Time','Matchup','Team','Player Name','Current Status','Reason'];
let cached;
let lastReport;

export function reportReferences(html, now) {
  const times=new Map();
  for(const [,url,day,hour,minute,period] of html.matchAll(reportLinks)){
    const hours=Number(hour)%12+(period.toUpperCase()==='PM'?12:0);
    if(Number(hour)<1||Number(hour)>12||Number(minute)>=60)continue;
    const clock=String(hours).padStart(2,'0')+':'+minute;
    const local=day+'T'+clock;
    const candidates=['-04:00','-05:00'].map(offset=>new Date(local+':00'+offset))
      .filter(time=>Number.isFinite(time.getTime())&&time<=now&&eastern.format(time)===day+', '+clock);
    if(!candidates.length)continue;
    const publishedAt=candidates.at(-1).toISOString();
    times.set(url,{url,publishedAt});
  }
  return [...times.values()].sort((a,b)=>b.publishedAt.localeCompare(a.publishedAt));
}

function textRows(items) {
  const rows=new Map();
  for(const item of items){
    if(!item.str?.trim())continue;
    const [x,y]=item.transform.slice(4);
    const key=Math.round(y);
    const row=rows.get(key)??[];
    row.push({x,text:item.str.trim()});
    rows.set(key,row);
  }
  return [...rows].sort(([a],[b])=>b-a).map(([y,words])=>({y,words:words.sort((a,b)=>a.x-b.x)}));
}

export function parseReportRows(pages,sourceUrl) {
  const games=new Map();
  let gameDate, game, team, pageColumns;
  for(const [pageIndex,items] of pages.entries()){
    const rows=textRows(items);
    const header=rows.find(({words})=>words.map(w=>w.text).join(' ')===columnLabels.join(' '));
    const title=rows.find(({words})=>words.map(w=>w.text).join(' ').startsWith('Injury Report:'));
    const footer=rows.find(({words})=>/^Page \d+ of \d+$/.test(words.map(w=>w.text).join(' ')));
    if(pageIndex===0&&!header)return games;
    if(header){
      const headerWords=header.words.flatMap(word=>word.text.split(/\s+/).map(()=>word));
      let word=0;
      const positions=columnLabels.map(label=>{
        const x=headerWords[word].x-2;
        word+=label.split(' ').length;
        return x;
      });
      pageColumns=positions;
    }
    if(!title||!footer)continue;
    const body=rows.filter(({y})=>y<(header?.y??(title.y-12))&&y>footer.y+6).map(({y,words})=>{
      const columns=Array.from({length:7},()=>[]);
      for(const {x,text} of words){
        const index=pageColumns.findLastIndex(position=>x>=position);
        if(index>=0)columns[index].push(text);
      }
      return {y,columns:columns.map(words=>words.join(' '))};
    });
    const players=body.filter(({columns})=>columns[4]&&allowedStatus.has(columns[5]));
    const reasons=new Map();
    for(const {y,columns} of body){
      if(!columns[6]||columns[6]==='NOT YET SUBMITTED')continue;
      const nearest=players.reduce((nearest,player)=>Math.abs(player.y-y)<Math.abs((nearest?.y??Infinity)-y)?player:nearest,null);
      if(nearest&&Math.abs(nearest.y-y)<15){
        const lines=reasons.get(nearest)??[];
        lines.push(columns[6]);
        reasons.set(nearest,lines);
      }
    }
    for(const row of body){
      const [date,,matchup,teamName,player,status,reason]=row.columns;
      if(date){
        const match=date.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
        const nextDate=match?[match[3],match[1],match[2]].join('-'):null;
        if(nextDate!==gameDate){
          gameDate=nextDate;
          game=null;
          team=null;
        }
      }
      if(matchup){
        game=null;
        team=null;
        if(gameDate&&/^[A-Z]{2,3}@[A-Z]{2,3}$/.test(matchup)){
          const key=gameDate+':'+matchup;
          game=games.get(key)??{players:[],submitted:new Set()};
          games.set(key,game);
        }
      }
      if(teamName)team=teamName;
      if(!game||!team)continue;
      if(reason==='None')game.submitted.add(team);
      if(!player||!allowedStatus.has(status)||!player.includes(','))continue;
      const [last,first]=player.split(',',2).map(part=>part.trim());
      if(!last||!first)continue;
      const name=(first+' '+last).replace(/-\s+/g,'-');
      game.submitted.add(team);
      game.players.push({name,team,status,statusCode:status.toUpperCase(),out:status==='Out',
        reason:(reasons.get(row)??[]).join(' ')||null,sourceUrl:sourceUrl+'#page='+(pageIndex+1)});
    }
  }
  return games;
}

async function request(url) {
  const result=await fetch(url,{signal:AbortSignal.timeout(4000),cache:'no-store'});
  if(!result.ok)throw new Error('NBA injury report unavailable');
  return result;
}

async function readLatest(now) {
  const html=await (await request(nbaInjuryUrl)).text();
  for(const {url,publishedAt} of reportReferences(html,now).slice(0,2)){
    try{
      const bytes=new Uint8Array(await (await request(url)).arrayBuffer());
      const pdf=await getDocumentProxy(bytes,{verbosity:0});
      try{
        const pages=[];
        for(let number=1;number<=pdf.numPages;number++){
          const page=await pdf.getPage(number);
          pages.push((await page.getTextContent()).items);
        }
        const games=parseReportRows(pages,url);
        if(games.size)return {publishedAt,games};
      }finally{
        await pdf.destroy?.();
      }
    }catch{}
  }
  return null;
}

export function readNbaAvailability(now=new Date()) {
  const time=now.getTime();
  if(!cached||time<cached.from||time>=cached.until){
    const task=readLatest(now).catch(()=>null).then(report=>{
      if(report){
        if(!lastReport||report.publishedAt>=lastReport.publishedAt)lastReport=report;
        return report;
      }
      const age=time-Date.parse(lastReport?.publishedAt);
      return age>=0&&age<6*3600000?lastReport:null;
    });
    cached={from:time,until:time+2*60000,task};
  }
  return cached.task;
}
