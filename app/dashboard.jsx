'use client';

import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, BadgeCheck, Bell, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Flag, House, Loader, RefreshCw, Settings as SettingsIcon, UserRound, X } from 'lucide-react';
import { average, dateKey, dayLabel, nextSlateChange, shift, slateDate, tipLabel, summary, round, signed } from '../lib/shared.mjs';
import { analyze, hitsStatLine, metrics, rankPlayerMarkets } from '../lib/analysis.mjs';
import { teamLogoPath } from '../lib/team-assets.mjs';
import { playerAvailability } from '../lib/player-availability.mjs';
import { nbaInjuryUrl } from '../lib/official-availability.mjs';
import { oneXBetNbaUrl, parseEnteredMarkets, validPlayerLine } from '../lib/player-markets.mjs';
import { screenshotMarketDraft } from '../lib/market-screenshot.mjs';
import { useAppRefresh } from './use-app-refresh.js';
import { useTrackedForecasts } from './use-tracked-forecasts.js';
import './scoreboard.css';
import './player-stats.css';

const icons={schedule:House,calendar:CalendarDays,notifications:Bell,settings:SettingsIcon,left:ChevronLeft,right:ChevronRight,down:ChevronDown,external:ArrowUpRight,refresh:RefreshCw,team:Flag,player:UserRound,close:X};
function Glyph({name}){
 const Icon=icons[name];
 return <Icon className="glyph" aria-hidden="true" size={16} strokeWidth={1.5}/>;
}
const fmt=(key,opts)=>dayLabel(key,opts);
const longDate=(key)=>fmt(key,{weekday:'long',month:'long',day:'numeric'});
const periods=['Day','Week','Month'];
const pageViews=['calendar','results','notifications','settings'];
const basePrefs={ready:false,results:true,daily:true};
const snapshotKey='courtvision:board:';
const notificationReadKey='courtvision:notifications-read';
const emptyNotificationRead={before:0,ids:[],dismissed:[]};
const accuracyPercent=({correct,total})=>Math.round(100*correct/total);
const indicators={correct:'Correct',incorrect:'Incorrect',pending:'Pending',void:'Excluded'};
function status(game){
 if(game.status==='scheduled'&&Date.parse(game.time)<Date.now())return 'Awaiting result';
 return {scheduled:'Scheduled',live:'Live',final:'Final',postponed:'Postponed',canceled:'Canceled'}[game.status]??game.status;
}
function Logo({team,small=false}) {
 const src=teamLogoPath(team.code);
 const [failed,setFailed]=useState(null);
 return <span className={'team-logo'+(small?' small':'')}>{src&&src!==failed?<img src={src} alt="" onError={()=>setFailed(src)}/>:<b>{team.code}</b>}</span>;
}
function TeamRow({team}) {
 return <div className="team-row"><Logo team={team}/><div><strong>{team.nickname}</strong><small>{team.code}{team.record?' · '+team.record:''}</small></div>{team.score!==null&&Number.isFinite(team.score)&&<span className="team-score">{team.score}</span>}</div>;
}
function ScoreTeam({team,winner=false}) {
 const hasScore=Number.isFinite(team.score);
 return <span className={'score-team'+(hasScore?' scored':'')+(winner?' score-winner':'')}>
  <Logo team={team}/>
  <span className="score-team-name"><span className="score-record">{hasScore?team.score:team.record??'—'}</span><strong>{team.nickname}</strong></span>
 </span>;
}
function winnerCode(game) {
 if(game.status!=='final'||!Number.isFinite(game.away.score)||!Number.isFinite(game.home.score)||game.away.score===game.home.score) return null;
 return game.away.score>game.home.score?game.away.code:game.home.code;
}
function MatchCard({game,onOpen}) {
 const winner=winnerCode(game);
 const accessibleDetails=Number.isFinite(game.away.score)&&Number.isFinite(game.home.score)
  ? [status(game),game.away.nickname+' '+game.away.score,game.home.nickname+' '+game.home.score]
  : [tipLabel(game.time)+' PHT',status(game),...[game.away,game.home].filter(t=>t.record).map(t=>t.nickname+' '+t.record)];
 return <article className="match-card scoreboard-card">
  <button className="score-open" onClick={onOpen} aria-label={'View '+game.away.nickname+' at '+game.home.nickname+' matchup. '+accessibleDetails.join(', ')}>
   <span className="score-teams"><ScoreTeam team={game.away} winner={winner===game.away.code}/><ScoreTeam team={game.home} winner={winner===game.home.code}/></span>
   <span className="score-meta">
    <b className={game.status==='live'?'live-score':undefined}>{game.status==='scheduled'?tipLabel(game.time):status(game)}</b>
    {(game.status==='scheduled'&&status(game)==='Awaiting result')&&<span>Awaiting result</span>}
   </span>
  </button>
 </article>;
}
function GameStrip({games,active,onOpen}) {
 const strip=useRef(null);
 useEffect(()=>{
  const list=strip.current, chosen=list?.querySelector('[aria-current="true"]');
  if(chosen&&(chosen.offsetLeft<list.scrollLeft||chosen.offsetLeft+chosen.offsetWidth>list.scrollLeft+list.clientWidth)){
   list.scrollLeft=chosen.offsetLeft-(list.clientWidth-chosen.offsetWidth)/2;
  }
 },[active,games.length]);
 return <nav ref={strip} className="game-strip" aria-label="Games on this date">
  {games.map(g=>{
   const scored=['final','live'].includes(g.status)&&Number.isFinite(g.away.score)&&Number.isFinite(g.home.score);
   const label=g.status==='scheduled'&&status(g)==='Scheduled'?tipLabel(g.time):status(g);
   const winner=winnerCode(g);
   const matchup=scored?`${g.away.nickname} ${g.away.score}, ${g.home.nickname} ${g.home.score}`:`${g.away.nickname} at ${g.home.nickname}`;
   return <button key={g.key} aria-current={g.key===active?'true':undefined} aria-label={`${label}, ${matchup}`} onClick={()=>onOpen(g.key)}>
    <small className={g.status==='live'?'strip-live':undefined}>{label}</small>
    <span className={scored?'strip-score':'strip-matchup'}>
     <Logo team={g.away} small/>
     {scored?<span><span className={winner===g.away.code?'strip-winner':undefined}>{g.away.score}</span>–<span className={winner===g.home.code?'strip-winner':undefined}>{g.home.score}</span></span>:
      <span className="strip-codes"><span>{g.away.code}</span><span className="strip-at">@</span><span>{g.home.code}</span></span>}
     <Logo team={g.home} small/>
    </span>
   </button>;
  })}
 </nav>;
}
function DateStrip({dates,date,today,onDay}) {
 const strip=useRef(null);
 useEffect(()=>{
  const list=strip.current;
  const chosen=list?.querySelector('[aria-pressed="true"]');
  if(chosen&&(chosen.offsetLeft<list.scrollLeft||chosen.offsetLeft+chosen.offsetWidth>list.scrollLeft+list.clientWidth)){
   list.scrollLeft=chosen.offsetLeft-(list.clientWidth-chosen.offsetWidth)/2;
  }
 },[date]);
 return <div className="date-strip" ref={strip} role="group" aria-label="Schedule dates">
  {dates.map(d=>{
   const relative=d===today?'Today':d===shift(today,1)?'Tomorrow':'';
   return <button key={d} aria-pressed={d===date} aria-current={d===today?'date':undefined}
    aria-label={longDate(d)+(relative?' · '+relative:'')} onClick={()=>onDay(d)}>
    <small>{fmt(d,{month:'short',day:'numeric'})}</small><strong>{fmt(d,{weekday:'short'})}</strong>
   </button>;
  })}
 </div>;
}
function ProjectionAccuracy({record}) {
 return <div className="projection-accuracy">
  <div className="projection-accuracy-heading"><span>Player projection accuracy</span>{record.total>0&&<strong>{accuracyPercent(record)}%</strong>}</div>
  <small>{record.total?`${record.correct} correct · ${record.incorrect} incorrect`:'No verified player results'}{record.pending>0&&` · ${record.pending} pending`}</small>
 </div>;
}
function Tracker({entries,date}) {
 const [period,setPeriod]=useState('Day');
 const anchor=new Date(date+'T12:00:00Z').getUTCDay();
 const weekStart=shift(date,-((anchor+6)%7));
 const filtered=entries.filter(e=>period==='Day'?e.date===date:period==='Week'? e.date>=weekStart&&e.date<=shift(weekStart,6):e.date.slice(0,7)===date.slice(0,7));
 return <section className="panel tracker">
  <h2 className="card-title">Player projections</h2>
  <div className="segmented">{periods.map(p=><button key={p} aria-pressed={p===period} onClick={()=>setPeriod(p)}>{p}</button>)}</div>
  <ProjectionAccuracy record={summary(filtered,'player')}/>
 </section>;
}
function Calendar({date,today,entries,onDay}) {
 const [month,setMonth]=useState(date.slice(0,7));
 useEffect(()=>setMonth(date.slice(0,7)),[date]);
 const first=month+'-01';
 const monthStart=new Date(first+'T12:00:00Z');
 const year=monthStart.getUTCFullYear();
 const monthIndex=monthStart.getUTCMonth();
 const days=new Date(Date.UTC(year,monthIndex+1,0)).getUTCDate();
 const offset=(monthStart.getUTCDay()+6)%7;
 const cells=Math.ceil((offset+days)/7)*7;
 const monthMove=(step)=>setMonth(new Date(Date.UTC(year,monthIndex+step,1,12)).toISOString().slice(0,7));
 return <section className="panel calendar-panel">
  <div className="calendar-head"><h2 aria-live="polite">{fmt(first,{month:'long',year:'numeric'})}</h2><div className="calendar-controls"><button className="icon-button" aria-label="Previous month" onClick={()=>monthMove(-1)}><Glyph name="left"/></button><button className="icon-button" aria-label="Next month" onClick={()=>monthMove(1)}><Glyph name="right"/></button></div></div>
  <div className="calendar-weekdays">{['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(word=><div className="weekday" key={word}>{word}</div>)}</div>
  <div className="calendar-grid">{Array.from({length:cells},(_,i)=>{
   const key=shift(first,i-offset);
   const cellMonth=key.slice(0,7);
   const record=summary(entries.filter(entry=>entry.date===key),'player');
   const dayLabel=fmt(key,{weekday:'long',month:'long',day:'numeric',year:'numeric'});
   return <button className={cellMonth===month?'day-cell':'day-cell adjacent-month'} key={key}
    aria-label={record.total?`${dayLabel}, ${record.correct} of ${record.total} player projections correct`:dayLabel}
    aria-current={key===today?'date':undefined} aria-pressed={key===date}
    onClick={()=>onDay(key)}>
    <span className="day-number">{Number(key.slice(-2))}</span>
    {record.total>0&&<span aria-hidden="true" className={'day-projection '+(record.correct===record.total?'good':record.correct===0?'bad':'mixed')}>{accuracyPercent(record)}%</span>}
   </button>;
  })}</div>
 </section>;
}
function RecapResult({label,prediction,actualLabel,actual,result}) {
 return <div className="recap-result">
  <span className="recap-forecast-label">{label}</span>
  <b className="recap-prediction">{prediction}</b>
  {actual&&<><span className="recap-actual-label">{actualLabel}</span><b className="recap-actual">{actual}</b></>}
  <span className="recap-verdict" data-result={result??'unavailable'}>{indicators[result]??'Unavailable'}</span>
 </div>;
}
function ResultMatchCard({entry,game,onOpen}) {
 const {away,home}=game;
 const {team,player}=entry;
 const hasScore=Number.isFinite(away.score)&&Number.isFinite(home.score);
 const winner=winnerCode(game);
 const gameStatus=status(game);
 const hasOutcome=Boolean(team?.actual)||Number.isFinite(player?.actual);
 const statusLabel=!hasScore&&gameStatus==='Awaiting result'&&hasOutcome?'Score unavailable':gameStatus;
 const stat=player?.stat;
 const range=player?.estimates?.pts;
 const metric=stat?metrics[stat.metric]?.toLowerCase():range?'points':null;
 const line=stat&&metric?`${stat.direction==='under'?'Under':'Over'} ${stat.line} ${metric}`:
  range?`${range.low}–${range.high} points`:null;
 const playerPrediction=player?[player.name,line].filter(Boolean).join(' · '):'No projection recorded';
 const actualStat=Number.isFinite(player?.actual)?`${player.actual}${metric?' '+metric:''}`:null;
 const matchupUrl='/?'+new URLSearchParams({date:entry.date,view:'results',game:entry.key});
 return <details className="recap-card" name="daily-matchups">
  <summary className="recap-toggle" aria-label={`${away.name??away.code} at ${home.name??home.code}, ${hasScore?`${away.score} to ${home.score}, `:''}${statusLabel}`}>
   <span className="recap-team"><Logo team={away}/><span>{away.nickname??away.code}</span></span>
   <span className="recap-score">
    {hasScore?<span className="recap-score-line">
     <span className={winner===away.code?'recap-winning':undefined}>{away.score}</span>
     <span>–</span>
     <span className={winner===home.code?'recap-winning':undefined}>{home.score}</span>
    </span>:gameStatus==='Scheduled'?<b>{tipLabel(game.time)}</b>:null}
    <small>{statusLabel}</small>
   </span>
   <span className="recap-team"><Logo team={home}/><span>{home.nickname??home.code}</span></span>
   <span className="recap-chevron"><Glyph name="down"/></span>
  </summary>
  <div className="recap-details">
   <RecapResult label="Player projection" prediction={playerPrediction}
    actualLabel="Actual" actual={actualStat} result={player?.result}/>
   {onOpen&&<a className="recap-matchup-link" href={matchupUrl} onClick={event=>{
    if(event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
    event.preventDefault();onOpen();
   }}>Full matchup <Glyph name="right"/></a>}
  </div>
 </details>;
}
function DayResults({date,entries,games,tracked,hidden,onBack,onOpen}) {
 const selections=entries.filter(e=>e.date===date);
 const gamesByKey=new Map(games.map(game=>[game.key,game]));
 return <section className="day-results" aria-labelledby="day-results-title" hidden={hidden}>
  <div className="day-results-heading">
   <button className="icon-button" aria-label="Back to calendar" onClick={onBack}><Glyph name="left"/></button>
   <h1 id="day-results-title">{longDate(date)}</h1>
  </div>
  {selections.length===0?<p className="panel empty">No recorded forecasts for this date.</p>:<>
   <div className="panel recap-total"><ProjectionAccuracy record={summary(selections,'player')}/></div>
   <div className="recap-matchups">
    {selections.map(entry=>{
     const matchup=gamesByKey.get(entry.key);
     return <ResultMatchCard key={entry.key} entry={entry} game={matchup??entry.game}
      onOpen={matchup||tracked[entry.key]?()=>onOpen(entry.key):null}/>;
    })}
   </div>
  </>}
 </section>;
}

const historyMetrics = { ...metrics, ptsAst:'Points + assists', rebAst:'Rebounds + assists' };
function historyValue(game, metric) {
 if(metric==='ptsAst') return game.pts+game.ast;
 if(metric==='rebAst') return game.reb+game.ast;
 return game[metric];
}
function Chart({player,metric,milestone=null,range=null,stat=null}) {
 const name=historyMetrics[metric];
 const rows=[...player.logs].reverse().map(game=>{
  const value=historyValue(game,metric);
  const date=fmt(dateKey(game.time),{month:'numeric',day:'numeric'});
  const match=range?value>=range.low&&value<=range.high:stat?value===stat.line?null:hitsStatLine(value,stat):milestone!==null?value>=milestone:null;
  return {game,value,date,match};
 });
 if(!rows.length) return <p className="help">No verified appearances for this chart.</p>;
 const averageValue=round(average(rows.map(row=>row.value)));
 const matches=rows.filter(row=>row.match===true).length;
 const misses=rows.filter(row=>row.match===false).length;
 const ties=stat?rows.length-matches-misses:0;
 const benchmark=stat?.line??milestone;
 const hasBenchmark=range!==null||benchmark!==null;
 const matchedLabel=range?'In range':stat?'Matched':'Reached';
 const outsideLabel=range?'Outside range':stat?'Missed':'Below milestone';
 const benchmarkLabel=range?'Projection '+range.low+'–'+range.high:stat?'Forecast line '+stat.line:'Chart milestone '+milestone;
 const peak=Math.max(1,...rows.map(row=>row.value),range?.high??0,benchmark??0);
 const step=Math.ceil(peak*1.12/4);
 const limit=step*4;
 const scale=(value)=>100*value/limit+'%';
 return <section className="history-chart" aria-label={name+' game history'}>
  <h4>Last {rows.length} games <span>·</span> {name}</h4>
  <p className="history-summary">{hasBenchmark&&<>{matches} {matchedLabel.toLowerCase()} · {misses} {outsideLabel.toLowerCase()} · {ties>0&&ties+' tied · '}</>}{averageValue} average</p>
  <div className="history-plot" aria-hidden="true">
   <div className="history-axis">{[4,3,2,1,0].map(tick=><span key={tick}>{tick*step}</span>)}</div>
   <div className="history-grid" style={{'--bar-count':rows.length}}>
    {range&&<div className="history-band" style={{bottom:scale(range.low),height:scale(range.high-range.low)}}/>}
    {benchmark!==null&&<div className="history-line" style={{bottom:scale(benchmark)}}/>}
    {rows.map(({game,value,match})=><div className="history-column" key={game.id}><div className={'history-bar '+(match===null?'':match?'within':'outside')} style={{height:scale(value)}}><b>{round(value)}</b></div></div>)}
   </div>
   <div className="history-dates" style={{'--bar-count':rows.length}}>{rows.map(({game,date})=><small key={game.id}>{date}<br/><strong>{game.opponent}</strong></small>)}</div>
  </div>
  {hasBenchmark&&<div className="history-legend"><span><i className="within"/>{matchedLabel}</span><span><i className="outside"/>{outsideLabel}</span><span><i className={range?'band':'line'}/>{benchmarkLabel}</span></div>}
  <details className="history-disclosure"><summary>Game-by-game values</summary>
   <table><thead><tr><th>Date (PHT)</th><th>Opponent</th><th>Value</th>{hasBenchmark&&<th>Result</th>}</tr></thead>
   <tbody>{rows.map(({game,value,date,match})=><tr key={game.id}><td>{date}</td><td>{game.opponent}</td><td>{round(value)}</td>{hasBenchmark&&<td className={match===null?'muted':match?'good':'bad'}>{match===null?'Tied line':match?matchedLabel:outsideLabel}</td>}</tr>)}</tbody></table>
  </details>
 </section>;
}

function AvailabilityBadge({report}) {
 const status=playerAvailability(report);
 if(!status) return null;
 return <span className={'availability-badge '+status.tone} data-long={status.mark?.length!==1} title={status.label}>
  {status.mark?<><span aria-hidden="true">{status.mark}</span><span className="sr-only">{status.label}</span></>:status.label}
 </span>;
}
function ReportTime({time,source}) {
 return time?<p className="help">Updated {fmt(dateKey(time),{month:'short',day:'numeric'})} at {tipLabel(time)} PHT · {source??'ESPN'}</p>:null;
}
function ScreenshotMarketReview({screenshot,position,onChange,onRemove}){
 const {file,recognized,stat,rows}=screenshot;
 const [previewUrl,setPreviewUrl]=useState(null);
 useEffect(()=>{
  const url=URL.createObjectURL(file);
  setPreviewUrl(url);
  return ()=>URL.revokeObjectURL(url);
 },[file]);
 const lineCount=rows.split('\n').filter(row=>row.trim()).length;
 const state=!recognized?'Couldn’t read image':lineCount===0?'No lines found':lineCount+' '+(lineCount===1?'line':'lines');
 return <details className="history-disclosure market-screenshot">
  <summary>Screenshot {position} · {state}</summary>
  <div className="market-screenshot-review">
   <p className="help">{file.name}</p>
   {previewUrl&&<img src={previewUrl} alt={'Imported player markets from screenshot '+position}/>}
   {recognized&&<label>Stat if the heading is cropped
    <select value={stat} onChange={event=>onChange({stat:event.target.value})}>
     <option value="">Auto-detect</option>
     <option value="points">Points</option><option value="rebounds">Rebounds</option><option value="assists">Assists</option>
    </select>
   </label>}
   <label>Market lines from screenshot {position}
    <textarea value={rows} onChange={event=>onChange({rows:event.target.value})} maxLength={12000} rows={3}
     placeholder="Player Name | rebounds | 8.5 | both" aria-describedby="matchup-markets-format"/>
   </label>
   <button type="button" className="text-button" onClick={onRemove}>Remove screenshot {position}</button>
  </div>
 </details>;
}
function PlayerProjection({game,player,onTrackPlayer,restore}) {
 const storageKey='courtvision:markets:'+game.key;
 const [input,setInput]=useState('');
 const [error,setError]=useState('');
 const [now,setNow]=useState(null);
 const [screenshots,setScreenshots]=useState([]);
 const [reading,setReading]=useState(false);
 const [scanMessage,setScanMessage]=useState('');
 const editedManual=useRef(false);
 useEffect(()=>{
  try{
   const saved=JSON.parse(localStorage.getItem(storageKey));
   if(saved)setInput(saved.input);
  }catch{}
 },[storageKey]);
 useEffect(()=>{
  const update=()=>setNow(Date.now());
  update();
  const delay=Date.parse(game.time)-Date.now();
  const timer=delay>0?setTimeout(update,delay+50):null;
  document.addEventListener('visibilitychange',update);
  return ()=>{clearTimeout(timer);document.removeEventListener('visibilitychange',update);};
 },[game.time]);
 const upcoming=game.status==='scheduled'&&(now===null||now<Date.parse(game.time));
 const [restoreId,metric,threshold,direction]=restore?.split('|')??[];
 const restorePlayer=game.analysis.players.find(item=>String(item.id)===restoreId);
 const restoreStat={metric,line:Number(threshold),direction};
 const alreadyTracked=String(player?.id)===restoreId&&player?.stat?.metric===metric&&
  player?.stat?.line===restoreStat.line&&player?.stat?.direction===direction;
 const canRestore=upcoming&&!alreadyTracked&&restorePlayer&&validPlayerLine({name:restorePlayer.name,...restoreStat});
 const explanation=!upcoming?'No player forecast was recorded before tipoff.':
  !game.analysis.playerReportAvailable?'A recent player availability report is needed before a line can be ranked.':
  game.analysis.marketAvailable?'The available lines don’t match an eligible player with enough recent game data.':
  'No current 1xBet player lines are available for this matchup.';
 function applyLines(event){
  event.preventDefault();
  if(reading)return;
  const allRows=[...screenshots.map(item=>item.rows),input].flatMap(value=>value.split(/\r?\n/).map(row=>row.trim()).filter(Boolean));
  const combined=[...new Set(allRows)].join('\n');
  const next=parseEnteredMarkets(combined);
  if(next.error){setError(next.error);return;}
  try{localStorage.setItem(storageKey,JSON.stringify({input:combined,checkedAt:next.checkedAt}));}catch{}
  setNow(next.checkedAt);
  if(next.checkedAt>=Date.parse(game.time)){setError('The matchup has started.');return;}
  const selection=rankPlayerMarkets(game,game.analysis,next,next.checkedAt);
  if(!selection){setError('These lines don’t match an eligible player with verified recent data and availability.');return;}
  onTrackPlayer(game,selection);
  setInput(combined);
  setScreenshots([]);
  setScanMessage('');
  setError('');
 }
 function updateScreenshot(index,changes){
  setScreenshots(previous=>previous.map((item,position)=>{
   if(position!==index)return item;
   if(changes.stat!==undefined){
    return {...item,stat:changes.stat,rows:screenshotMarketDraft(item.recognized,game.analysis.players.map(p=>p.name),changes.stat)};
   }
   return {...item,...changes};
  }));
 }
 async function importScreenshots(event){
  const selected=Array.from(event.currentTarget.files??[]);
  event.currentTarget.value='';
  if(!selected.length)return;
  setError('');
  setScanMessage('');
  if(selected.length>6){setError('Choose up to six screenshots at once.');return;}
  const files=selected.filter(file=>['image/png','image/jpeg','image/webp'].includes(file.type)&&file.size<=12*1024*1024);
  if(files.length!==selected.length){
   setError('Some images were skipped. Choose PNG, JPEG, or WebP screenshots up to 12 MB each.');
  }
  if(!files.length)return;
  if(!editedManual.current)setInput('');
  setScreenshots([]);
  setReading(true);
  setScanMessage('Loading screenshot reader…');
  let recognized=[];
  try{
   const {readMarketScreenshots}=await import('../lib/read-market-screenshot.mjs');
   recognized=await readMarketScreenshots(files,(index,percent)=>
    setScanMessage('Reading screenshot '+(index+1)+' of '+files.length+'… '+percent+'%'));
   setScanMessage('Review each screenshot, then select Rank listed lines to compare them together.');
  }catch{
   setScanMessage('');
   setError('The screenshot reader couldn’t start. You can try again or enter the lines below.');
  }finally{
   const names=game.analysis.players.map(p=>p.name);
   setScreenshots(files.map((file,index)=>({id:index,file,recognized:recognized[index],stat:'',
    rows:screenshotMarketDraft(recognized[index],names)})));
   setReading(false);
  }
 }
 return <section className="panel stat-panel player-projection">
  <div className="section-label">Player projection</div>
  {player?<PlayerForecast game={game} player={player}/>:<><h2>Projection unavailable</h2><p className="help">{explanation}</p></>}
  {canRestore&&<div className="history-disclosure">
   <p>{restorePlayer.name} · {direction==='over'?'Over':'Under'} {restoreStat.line} {metrics[metric].toLowerCase()}</p>
   <button className="primary" onClick={()=>onTrackPlayer(game,{...restorePlayer,stat:restoreStat,restored:true,result:'pending'})}>Restore earlier projection</button>
  </div>}
  {upcoming&&player?.market?.method!=='feed'&&<details className="history-disclosure market-entry">
   <summary>Import or enter 1xBet lines</summary>
   <p className="help">Choose up to six screenshots of this game’s full-game points, rebounds, or assists markets. Images are read on your device.</p>
   <a href={oneXBetNbaUrl} target="_blank" rel="noreferrer">1xBet NBA markets <Glyph name="external"/></a>
   <form onSubmit={applyLines}>
    <label className="market-import">Import screenshots
     <input type="file" accept="image/png,image/jpeg,image/webp" multiple onChange={importScreenshots} disabled={reading}/>
    </label>
    {scanMessage&&<p className="help" role="status">{scanMessage}</p>}
    {screenshots.map((item,index)=><ScreenshotMarketReview key={item.id}
     screenshot={item} position={index+1} onChange={changes=>updateScreenshot(index,changes)}
     onRemove={()=>setScreenshots(previous=>previous.filter((_,position)=>position!==index))}/>)}
    <label htmlFor="matchup-markets">{screenshots.length?'Additional player markets':'Listed player markets'}</label>
    <textarea id="matchup-markets" value={input} onChange={event=>{editedManual.current=true;setInput(event.target.value);}} maxLength={12000} rows={3}
     placeholder="Player Name | rebounds | 8.5 | both" aria-describedby="matchup-markets-format"/>
    <p className="help" id="matchup-markets-format">Use one row per line. Separate the player, stat, number, and side with |. Ranking saves the strongest eligible line on this device.</p>
    {error&&<p role="alert" className="bad">{error}</p>}
    <button type="submit" className="text-button" disabled={reading}>Rank listed lines</button>
   </form>
  </details>}
 </section>;
}
function PlayerForecast({game,player}) {
 const {stat}=player;
 const metric=stat?.metric??'pts';
 const statName=metrics[metric].toLowerCase();
 const range=stat?null:player.estimates.pts;
 const direction=stat?.direction==='under'?'Under':'Over';
 const opponent=player.team===game.home.code?game.away:game.home;
 const availability=game.analysis.injuries?.find(item=>String(item.id)===String(player.id));
 const listedStatus=playerAvailability(availability);
 return <>
  <h2 className="player-with-badge">{player.name} <AvailabilityBadge report={availability}/></h2>
  <div className="projection-headline">{stat?direction+' '+stat.line:range.low+'–'+range.high} {statName}</div>
  <div className="projection-context">{game.away.code} at {game.home.code} · {tipLabel(game.time)} PHT</div>
  {player.restored&&<p className="help">Earlier projection restored on this device.</p>}
  {!player.restored&&<>
  {player.market&&<p className="help">{player.market.method==='feed'?'1xBet line via OpticOdds':'1xBet line you entered'} · {tipLabel(player.market.checkedAt)} PHT</p>}
  {stat?<p>{player.name} finished {direction.toLowerCase()} this line in {stat.hits} of their last {player.logs.length} verified appearances. They averaged {round(average(player.logs.map(g=>g[metric])))} {statName} in {player.min} minutes per game.</p>:<p>{player.why}</p>}
  {stat&&<p className="help">{listedStatus?.mark==='P'?'Listed as Probable. Check the confirmed lineup closer to tipoff.':listedStatus?.mark==='A'?'Listed as Available in the matchup report.':listedStatus?listedStatus.label+' in the saved report.':'No injury designation in the checked report. Game participation is unconfirmed.'}</p>}
  <div className="projection-facts">
   {stat?<span>{stat.probability}% estimated chance</span>:<span>{player.min} min / game</span>}
   <span>{player.vsCount?player.vsCount+' vs. '+opponent.code:'No recent games vs. '+opponent.code}</span>
  </div>
  </>}
  <Chart player={player} metric={metric} range={range} stat={stat}/>
  {!player.restored&&<details className="history-disclosure projection-disclosure"><summary>Full breakdown</summary>
   <p>Projection center {stat?.center??range.center} {statName}. {player.vsCount?player.vsCount+' recent '+(player.vsCount===1?'appearance':'appearances')+' against '+opponent.nickname+' informed the projection.':'Recent appearances supplied the projection.'}</p>
   {player.market?<p>Courtvision ranks the listed lines using recent results. Appearances against this opponent receive a little more weight.</p>:
    <p>The calendar checks this recorded {stat?statName+' line':'points range'}.</p>}
   {listedStatus&&<p>Availability report · {listedStatus.label}{availability.reason?' · '+availability.reason:''}.</p>}
  </details>}
  {player.result!=='pending'&&<p className={player.result==='correct'?'good':'muted'}>{indicators[player.result]}{Number.isFinite(player.actual)?' · '+player.actual+' '+statName:''}</p>}
 </>;
}
const playerColumns=[
 ['games','G','Games in sample'],['pts','PTS','Points'],['reb','REB','Rebounds'],['ast','AST','Assists'],
 ['stl','STL','Steals'],['blk','BLK','Blocks'],['to','TO','Turnovers'],['min','MIN','Minutes'],
 ['fg','FG%','Field goal percentage'],['threePct','3FG%','Three-point percentage'],
 ['threeMade','3PM','Three-pointers made'],['ft','FT%','Free throw percentage']
];
const rosterValue=(player,key)=>key==='games'?player.logs.length:player[key]??player.advanced?.[key]??null;

function PlayerPhoto({id,name}) {
 const [failed,setFailed]=useState(false);
 const initials=name.trim().split(/\s+/).slice(0,2).map(word=>word[0]).join('').toUpperCase();
 return <span className="roster-photo" aria-hidden="true">
  {failed||!/^\d+$/.test(id)?initials:<img src={'https://a.espncdn.com/i/headshots/nba/players/full/'+id+'.png'} alt="" loading="lazy" referrerPolicy="no-referrer" onError={()=>setFailed(true)}/>}
 </span>;
}
function AvailabilityReport({items,available,time,source,heading='Player availability'}) {
 return <section className="panel stat-panel availability">
  <h3>{heading}</h3>
  {items.length?<ul className="availability-list">{items.map(p=>{
   const status=playerAvailability(p);
   return <li key={p.id}><span><strong>{p.name}</strong><small>{[p.team,p.reason].filter(Boolean).join(' · ')}{p.sourceUrl&&<> · <a href={p.sourceUrl} target="_blank" rel="noreferrer">NBA report</a></>}</small></span>
    <span className="reported-status"><AvailabilityBadge report={p}/><span aria-hidden={Boolean(status?.mark)}>{status?.label??'Status unavailable'}</span></span></li>;
  })}</ul>:<p className="help">{available?'No players listed for this selection.':'A recent availability report is unavailable.'}</p>}
  <ReportTime time={time} source={source}/>
 </section>;
}
function PlayerIdentity({player,report}) {
 const position=[player.pos,player.jersey?'#'+player.jersey:null].filter(Boolean).join(' · ');
 return <span className="roster-identity">
  <span>{player.name}</span> <AvailabilityBadge report={report}/>
  {position&&<small> · {position}</small>}
 </span>;
}
function PlayerStats({game,team}) {
 const [metric,setMetric]=useState('pts');
 const [sort,setSort]=useState('pts');
 const [view,setView]=useState('Stats');
 const [selected,setSelected]=useState(null);
 const [threshold,setThreshold]=useState('');
 const key='courtvision:milestone:'+game.key;
 useEffect(()=>{try{setThreshold(localStorage.getItem(key)??'');}catch{}},[key]);
 const report=game.analysis.injuries;
 const reportedById=new Map((report??[]).map(item=>[String(item.id),item]));
 const list=game.analysis.players.filter(p=>p.team===team.code)
  .sort((a,b)=>(rosterValue(b,sort)??-Infinity)-(rosterValue(a,sort)??-Infinity)||b.min-a.min);
 const statsIds=new Set(list.map(player=>String(player.id)));
 const shownReports=(report??[]).filter(item=>item.team?.toLowerCase()===team.name.toLowerCase()||statsIds.has(String(item.id)));
 const roster=[...list,...shownReports.filter(item=>!statsIds.has(String(item.id)))]
  .sort((a,b)=>a.name.localeCompare(b.name));
 const limit=threshold!==''?Number(threshold):null;
 return <section className="player-directory" aria-labelledby="player-directory-title">
  <h2 className="sr-only" id="player-directory-title">{team.nickname} player stats</h2>
  <div className="directory-toggle" role="group" aria-label="Player view">
   {['Stats','Roster'].map(item=><button key={item} aria-pressed={view===item} onClick={()=>setView(item)}>{item}</button>)}
  </div>
  {view==='Roster'?<>
   <ul className="recent-roster">{roster.map(player=>{
    const listed=reportedById.get(String(player.id));
    return <li key={player.id}><PlayerPhoto id={player.id} name={player.name}/><div><PlayerIdentity player={player} report={listed}/><span className="roster-detail">{[playerAvailability(listed)?.label,listed?.reason].filter(Boolean).join(' · ')||'No listed status'}{listed?.sourceUrl&&<> · <a href={listed.sourceUrl} target="_blank" rel="noreferrer">NBA report</a></>}</span></div></li>;
   })}</ul>
   <p className="help">Players from recent box scores and the matchup report.</p>
  </>:<>
   {list.length?<div className="roster-scroll" tabIndex={0} aria-label="Player stat columns, scroll for more">
    <div className="roster-table" role="table" aria-label={team.nickname+' recent player stats'} style={{'--column-count':playerColumns.length}}>
     <div className="roster-header" role="row"><span className="roster-lane" aria-hidden="true"/>{playerColumns.map(([id,short,label],index)=><div role="columnheader" key={id} aria-sort={sort===id?'descending':undefined} style={{gridColumn:index+2}}><button title={label} aria-pressed={sort===id} onClick={()=>setSort(id)}>{short}{sort===id&&<Glyph name="down"/>}</button></div>)}</div>
     {list.map(player=>{
     const id=player.team+':'+player.id;
     const open=selected===id;
     return <Fragment key={id}>
      <div className="roster-row" role="row"><div className="roster-lane" aria-hidden="true"><PlayerPhoto id={player.id} name={player.name}/></div>
       <div className="roster-player" role="rowheader"><button aria-expanded={open} onClick={()=>setSelected(open?null:id)}><PlayerIdentity player={player} report={reportedById.get(String(player.id))}/></button></div>
       {playerColumns.map(([stat],index)=>{const value=rosterValue(player,stat);return <div role="cell" key={stat} style={{gridColumn:index+2}} className={'roster-metric'+(sort===stat?' sorted-stat':'')}>{Number.isFinite(value)?(stat==='games'?value:value.toFixed(1)):'—'}</div>;})}
      </div>
      {open&&<div className="roster-chart" role="row"><div className="panel projection-chart" role="cell" aria-colspan={playerColumns.length+1}><div className="section-top"><h3>{player.name}</h3><select aria-label="Player statistic" value={metric} onChange={e=>setMetric(e.target.value)}>{Object.entries(historyMetrics).map(([k,v])=><option value={k} key={k}>{v}</option>)}</select></div>
       <label className="milestone">Chart milestone <input type="number" min="0" max="150" step="any" value={threshold} placeholder="Optional" onChange={e=>{const v=e.target.value;if(v===''||Number(v)>=0&&Number(v)<=150){setThreshold(v);try{localStorage.setItem(key,v);}catch{}}}}/></label>
       <Chart player={player} metric={metric} milestone={limit}/>
      </div></div>}
     </Fragment>;
    })}
    </div>
   </div>:<p className="empty">Verified player logs are unavailable for this team.</p>}
   <p className="help directory-notice">Recent games shown in G · Scroll for shooting stats<br/>{report===null?'Availability report unavailable.':'A player without a badge has no listed status.'}</p>
  </>}
  <ReportTime time={game.analysis.injuryAt} source={game.analysis.injurySource}/>
 </section>;
}
function TeamStats({game}) {
 const {away,home,h2h}=game.analysis;
 return <><h2>Team form</h2><div className="team-stats-grid">{[[game.away,away],[game.home,home]].map(([team,form])=><section className="panel stat-panel" key={team.code}><div className="section-top"><TeamRow team={{...team,score:null}}/><strong className="good">{form.wins}–{form.losses}</strong></div>
  {form.results.length?<><div className="stat-grid"><div><small>Points per game</small><b>{form.scored}</b></div><div><small>Allowed</small><b>{form.allowed}</b></div><div><small>Margin</small><b>{signed(form.differential)}</b></div></div>
  {form.rating&&<p className="help">Estimated per 100 possessions · offense {form.rating.off} · defense {form.rating.def} · {form.rating.games} games</p>}
  {form.results.map(g=><div className="form-row" key={g.id}><span>{fmt(dateKey(g.time),{month:'short',day:'numeric'})} · {g.opponent}</span><b className={g.score>g.allowed?'good':'bad'}>{g.score>g.allowed?'W':'L'} {g.score}–{g.allowed}</b></div>)}</>:<p className="help">Recent final scores are unavailable.</p>}</section>)}</div>
 <section className="panel stat-panel"><h3>Head to head</h3>{h2h.length?h2h.map(g=><div className="form-row" key={g.id}><span>{longDate(dateKey(g.time))}</span><b>{home.code} {g.score}–{g.allowed} {away.code}</b></div>):<p className="help">No verified head-to-head games in the available history.</p>}</section></>;
}
function MatchSide({team}) {
 return <div className="match-side"><Logo team={team}/><span><b>{Number.isFinite(team.score)?team.score:team.record??'—'}</b><small>{team.nickname}</small></span></div>;
}
function winnerEstimate(game) {
 const team=game?.analysis.team;
 if(!team||!Number.isFinite(team.probability)||team.probability<0||team.probability>100)return null;
 return [game.away,game.home].some(side=>side.code===team.code)?team:null;
}
function GameWinner({game,children,showDetails=false}) {
 const estimate=winnerEstimate(game);
 const sides=estimate?[game.away,game.home].map(team=>({
  team, chance:team.code===estimate.code?estimate.probability:100-estimate.probability,
 })):null;
 const winner=showDetails&&game?[game.away,game.home].find(side=>side.code===winnerCode(game)):null;
 return <section className="game-winner" aria-label="Game winner">
  <div className="game-winner-heading"><h3>Game winner</h3>{estimate&&<small>Pregame estimate</small>}</div>
  {children}
  {sides?<><div className="winner-options">{sides.map(({team,chance})=><div key={team.code} className="winner-option" data-favorite={chance>50||undefined}>
   <span>{team.code}</span><strong>{chance}%</strong>
  </div>)}</div>
   <div className="winner-split" aria-hidden="true">{sides.map(({team,chance})=><span key={team.code} data-favorite={chance>50||undefined} style={{flexBasis:chance+'%'}}/>)}</div>
  </>:<p className="game-winner-note">{game?'No pregame estimate for this matchup.':'No matchups to compare.'}</p>}
  {winner&&<p className="game-winner-note">Final winner · {winner.nickname??winner.code}</p>}
  {showDetails&&estimate?.why?.length>0&&<details className="winner-method">
   <summary>How it’s estimated</summary><ul>{estimate.why.map(reason=><li key={reason}>{reason}</li>)}</ul>
  </details>}
 </section>;
}
function DataForecasts({games,updatedAt}) {
 const [selectedGame,setSelectedGame]=useState('');
 const game=games.find(item=>item.key===selectedGame)??games.find(winnerEstimate)??games[0];
 const ready=games.filter(item=>item.analysis.player).length;
 return <section className="panel source-panel">
  <h3 className="card-title">Data &amp; forecasts</h3>
  <div className="projection-coverage">
   <div><span id="projection-coverage-label">Player projections</span>{games.length>0&&<strong>{Math.round(100*ready/games.length)}%</strong>}</div>
   {games.length>0&&<progress value={ready} max={games.length} aria-labelledby="projection-coverage-label" aria-describedby="projection-coverage-note"/>}
   <small id="projection-coverage-note">{games.length?(`${ready} of ${games.length} games with projections`):'No games to project'}</small>
  </div>
  <GameWinner game={game}>
   {games.length>1&&<select aria-label="Game winner matchup" value={game.key} onChange={event=>setSelectedGame(event.target.value)}>
    {games.map(item=><option key={item.key} value={item.key}>{item.away.code} @ {item.home.code}</option>)}
   </select>}
  </GameWinner>
  <div className="source-update"><span>Last update</span><b>{updatedAt?fmt(dateKey(updatedAt),{month:'short',day:'numeric'})+' · '+tipLabel(updatedAt):'Unavailable'}</b></div>
 </section>;
}
function Detail({game,games,activeTab,onTab,onOpen,onClose,backLabel,onTrackPlayer,restore}) {
 const {player}=game.analysis;
 const selectedTeam=[game.away,game.home].find(side=>side.code===activeTab);
 const tab=selectedTeam?.code??'prediction';
 const matchTabs=[['prediction','Prediction'],[game.away.code,game.away.code],[game.home.code,game.home.code]];
 const startTime=tipLabel(game.time);
 const startDate=fmt(dateKey(game.time),{month:'short',day:'numeric',year:'numeric'});
 return <section className="detail-view">
 <div className="match-navigation"><button className="back-button" onClick={onClose} aria-label={backLabel}><Glyph name="left"/></button>
 <GameStrip games={games} active={game.key} onOpen={onOpen}/></div>
 <div className="detail-head"><MatchSide team={game.away}/><div className="match-start">
  <h2>{game.status==='scheduled'&&status(game)==='Scheduled'?startTime:status(game)}</h2>
  <time dateTime={game.time}>{startDate}</time><small>{game.status!=='scheduled'?startTime+' PHT':'PHT'}</small>
 </div><MatchSide team={game.home}/></div>
 <div className="tabs match-tabs" role="group" aria-label="Matchup tabs">{matchTabs.map(([id,label])=><button key={id} aria-pressed={tab===id} onClick={()=>onTab(id)}>{label}</button>)}</div>
 {tab==='prediction'&&<div className="detail-panels game-analysis"><div className="panel matchup-winner"><GameWinner game={game} showDetails/></div>
 <PlayerProjection game={game} player={player} onTrackPlayer={onTrackPlayer} restore={restore}/>
 <AvailabilityReport items={game.analysis.injuries??[]} available={game.analysis.injuries!==null} time={game.analysis.injuryAt} source={game.analysis.injurySource}/></div>}
 {tab==='prediction'&&<details className="history-disclosure matchup-team-form"><summary>Team stats</summary><TeamStats game={game}/></details>}
 {selectedTeam&&<PlayerStats key={selectedTeam.code} game={game} team={selectedTeam}/>}
 <div className="sources"><a href={game.url} target="_blank" rel="noreferrer">{game.source} <Glyph name="external"/></a><a href={nbaInjuryUrl} target="_blank" rel="noreferrer">Official injury reports <Glyph name="external"/></a>{game.lockedAt&&<span>Forecast recorded {tipLabel(game.lockedAt)} PHT on {fmt(dateKey(game.lockedAt),{month:'short',day:'numeric'})}</span>}</div>
 </section>;
}
function readNotificationState(fallback=emptyNotificationRead) {
 try {
  const stored=JSON.parse(localStorage.getItem(notificationReadKey));
  if(Number.isFinite(stored))return {...emptyNotificationRead,before:stored};
  if(Number.isFinite(stored?.before)&&Array.isArray(stored.ids)){
   return {before:stored.before,ids:stored.ids,dismissed:Array.isArray(stored.dismissed)?stored.dismissed:[]};
  }
 }catch{}
 return fallback;
}

const inboxClearWidth=76;
const inboxDismissDuration=240;

function NotificationCard({alert,unread,onClear}) {
 const row=useRef(null);
 const gesture=useRef(null);
 const frame=useRef(null);
 const [dragOffset,setDragOffset]=useState(null);
 const [dismissHeight,setDismissHeight]=useState(0);
 useEffect(()=>()=>{if(frame.current!==null)cancelAnimationFrame(frame.current);},[]);

 function clear(){
  if(dismissHeight)return;
  if(window.matchMedia('(prefers-reduced-motion: reduce)').matches){onClear();return;}
  setDismissHeight(row.current.offsetHeight);
  // Commit the dismissal even if the inbox closes during the animation.
  window.setTimeout(onClear,inboxDismissDuration);
 }
 function start(event){
  if(event.button!==0||!event.isPrimary||dismissHeight)return;
  gesture.current={id:event.pointerId,x:event.clientX,y:event.clientY,swiping:false};
  event.currentTarget.setPointerCapture(event.pointerId);
 }
 function move(event){
  const active=gesture.current;
  if(active?.id!==event.pointerId)return;
  const dx=active.x-event.clientX;
  if(!active.swiping){
   const dy=Math.abs(event.clientY-active.y);
   if(dy>8&&dy>=Math.abs(dx)){gesture.current=null;return;}
   if(Math.abs(dx)<=8)return;
   active.swiping=true;
  }
  active.offset=Math.min(inboxClearWidth,Math.max(0,dx));
  if(frame.current===null)frame.current=requestAnimationFrame(()=>{
   frame.current=null;
   setDragOffset(active.offset);
  });
 }
 function finish(event){
  const active=gesture.current;
  if(active?.id!==event.pointerId)return;
  gesture.current=null;
  if(frame.current!==null){cancelAnimationFrame(frame.current);frame.current=null;}
  setDragOffset(null);
  if(event.type==='pointerup'&&active.swiping&&active.x-event.clientX>=inboxClearWidth)clear();
 }
 return <li className="inbox-swipe" ref={row} data-dismissing={Boolean(dismissHeight)||undefined}
  style={{'--clear-width':inboxClearWidth+'px','--swipe-offset':(dragOffset??0)+'px',
   '--dismiss-height':dismissHeight+'px','--dismiss-duration':inboxDismissDuration+'ms'}}>
  <button className="inbox-clear" aria-label={'Clear notification for '+alert.name} onClick={clear} disabled={Boolean(dismissHeight)}>
   <span><Glyph name="close"/>Clear</span>
  </button>
  <div className="panel inbox-card" data-dragging={dragOffset!==null||undefined} onPointerDown={start} onPointerMove={move}
   onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}>
   <span className="inbox-card-icon"><Glyph name={alert.field}/></span>
   <span className="inbox-card-content">
    <strong>{alert.name}</strong>
    <span className="inbox-card-meta">{alert.label} · <time dateTime={new Date(alert.settledAt).toISOString()}>{tipLabel(alert.settledAt)} PHT</time></span>
    {alert.line&&<span className="inbox-prediction">{alert.line}</span>}
    <span className={alert.line?'inbox-actual':'inbox-prediction'}>{alert.actual}</span>
   </span>
   <span className="inbox-verdict" data-verdict={alert.verdict}>{indicators[alert.verdict]}</span>
   {unread&&<><span className="inbox-unread-dot" aria-hidden="true"/><span className="sr-only">Unread</span></>}
  </div>
 </li>;
}

function Notifications({alerts,unread,onMarkAll,onClear,onClearAll,onClose}) {
 const confirmation=useRef(null);
 const confirmationTitle=useRef(null);
 const today=dateKey();
 const yesterday=shift(today,-1);
 const groups=new Map();
 for(const alert of alerts){
  const date=dateKey(alert.settledAt);
  if(!groups.has(date))groups.set(date,[]);
  groups.get(date).push(alert);
 }
 function confirmClearAll(){
  const dialog=confirmation.current;
  dialog.returnValue='';
  dialog.showModal();
  confirmationTitle.current.focus();
 }
 return <section className="notification-inbox" aria-labelledby="notifications-heading">
  <header className="inbox-toolbar">
   <h1 id="notifications-heading">Notifications</h1>
   <button className="icon-button inbox-close" aria-label="Close notifications" onClick={onClose}><Glyph name="close"/></button>
  </header>
  {alerts.length>0&&<div className="inbox-actions">
   {unread.size>0&&<button className="text-button inbox-mark-read" onClick={onMarkAll}>Mark all as read</button>}
   <button className="text-button inbox-clear-all" aria-haspopup="dialog" onClick={confirmClearAll}><Glyph name="close"/>Clear all</button>
  </div>}
  {[...groups].map(([date,items])=><details className="inbox-group" key={date} open>
   <summary className="inbox-group-toggle">
    <Glyph name="down"/>
    <span className="inbox-group-date">
     <strong>{date===today?'Today':date===yesterday?'Yesterday':fmt(date,{weekday:'long'})}</strong>
     <time dateTime={date}>{fmt(date,{month:'long',day:'numeric',year:'numeric'})}</time>
    </span>
    <span className="inbox-count" aria-hidden="true">{items.length}</span>
    <span className="sr-only">{items.length===1?'1 notification':`${items.length} notifications`}</span>
   </summary>
   <ul className="inbox-cards">{items.map(alert=><NotificationCard key={alert.id} alert={alert} unread={unread.has(alert.id)}
    onClear={()=>onClear(alert.id)}/>)}</ul>
  </details>)}
  {groups.size===0&&<p className="panel empty inbox-empty" role="status">No notifications</p>}
  <dialog ref={confirmation} className="inbox-confirm" aria-labelledby="inbox-confirm-title" aria-describedby="inbox-confirm-description"
   onClose={event=>{if(event.currentTarget.returnValue==='clear')onClearAll();}}>
   <form method="dialog">
    <h2 id="inbox-confirm-title" ref={confirmationTitle} tabIndex={-1}>Clear notifications?</h2>
    <p id="inbox-confirm-description">This clears every alert in your inbox. Your forecasts and calendar results stay saved.</p>
    <div className="inbox-confirm-actions">
     <button type="submit" value="cancel">Cancel</button>
     <button type="submit" value="clear">Clear all</button>
    </div>
   </form>
  </dialog>
 </section>;
}
function Settings({data,prefs,setPrefs,install,installable,message,setMessage}) {
 const [enabled,setEnabled]=useState(false);
 const [permission,setPermission]=useState('default');
 useEffect(()=>{
   if('serviceWorker' in navigator) navigator.serviceWorker.getRegistration().then(r=>r?.pushManager?.getSubscription()).then(s=>setEnabled(Boolean(s))).catch(()=>{});
   if('Notification' in window)setPermission(Notification.permission);
 },[]);
 async function enableResultAlerts() {
  if(!('Notification' in window)||!('serviceWorker' in navigator)){
   setMessage('On iPhone, add Courtvision to your Home Screen and open it there to enable device alerts.');
   return;
  }
  try {
   const granted=await Notification.requestPermission();
   setPermission(granted);
   if(granted==='granted')setPrefs({...prefs,results:true});
   setMessage(granted==='granted'?'Device result alerts enabled.':'You can allow notifications in your browser or device settings.');
  } catch {
   setMessage('This browser could not enable device alerts. Results are still available in Courtvision.');
  }
 }
 async function subscription(enable,nextPrefs=prefs) {
  if(!navigator.onLine){setMessage('Connect to the internet to change push settings.');return;}
  if(!data.pushKey||!('serviceWorker' in navigator)||!('PushManager' in window)||!('Notification' in window)){setMessage('Push setup or browser support is unavailable.');return;}
  try {
   const reg=await navigator.serviceWorker.getRegistration();
   if(!reg?.active) throw new Error('Reload once the app finishes setting up offline access.');
   let sub=await reg.pushManager.getSubscription();
   if(enable){
    if(await Notification.requestPermission()!=='granted'){setMessage('Notification permission was not granted.');return;}
    const base=data.pushKey.replaceAll('-','+').replaceAll('_','/');
    const bytes=Uint8Array.from(atob(base.padEnd(Math.ceil(base.length/4)*4,'=')),s=>s.charCodeAt(0));
    sub??=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:bytes});
    const res=await fetch('/api/push',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({subscription:sub.toJSON(),preferences:nextPrefs})});
    if(!res.ok) throw new Error('Could not save notification settings.');
   }else if(sub){
    const json=sub.toJSON();
    const res=await fetch('/api/push',{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({endpoint:sub.endpoint,auth:json.keys.auth})});
    if(!res.ok) throw new Error('Could not disable notifications.');
    await sub.unsubscribe();
   }
   setEnabled(enable);
   setMessage(enable?'Notifications enabled on this device.':'Notifications disabled on this device.');
  }catch(e){setMessage(e.message);}
 }
 return <div className="settings-view"><section className="panel stat-panel"><h2>Notifications</h2>
  <p>{data.pushKey?'Choose which NBA updates this device receives.':'Courtvision checks your saved forecasts while the app is open and when you return.'}</p>
  {Object.entries(data.pushKey?{ready:'New forecasts',results:'Verified team and player results',daily:'Daily results summary'}:{results:'Team and player result alerts'}).map(([key,label])=><label className="setting-row" key={key}>{label}<input type="checkbox" checked={prefs[key]} onChange={e=>{const next={...prefs,[key]:e.target.checked};setPrefs(next);if(enabled&&data.pushKey)subscription(true,next);}}/></label>)}
  {data.pushKey?<button className="primary" onClick={()=>subscription(!enabled)}>{enabled?'Disable push notifications':'Enable push notifications'}</button>:
   <button className="primary" onClick={enableResultAlerts} disabled={permission==='granted'}>{permission==='granted'?'Device alerts allowed':'Enable device alerts'}</button>}
  {message&&<p role="status" className="help">{message}</p>}
 </section><section className="panel stat-panel"><div className="section-label">Home screen</div><h2>Install Courtvision</h2><p>Open saved schedules and analyses from your home screen. Previously viewed data remains available offline.</p><button className="primary" onClick={install}>{installable?'Install app':'Show install instructions'}</button></section></div>;
}

export default function Dashboard({initial,initialView,initialGame,initialTab,initialFollowSlate,initialRestore}) {
 const [data,setData]=useState(initial), [date,setDate]=useState(initial.date), [view,setView]=useState(pageViews.includes(initialView)?initialView:'schedule');
 const [gameKey,setGameKey]=useState(typeof initialGame==='string'?initialGame:null);
 const [gameTab,setGameTab]=useState(initialTab??'prediction');
 const [followSlate,setFollowSlate]=useState(initialFollowSlate);
 const [offline,setOffline]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [prefs,setPrefs]=useState(basePrefs),[prompt,setPrompt]=useState(null),[notice,setNotice]=useState(''),[installHelp,setInstallHelp]=useState(false);
 const {tracked,trackPlayer,resultHistory}=useTrackedForecasts(data,prefs);
 const [notificationRead,setNotificationRead]=useState(emptyNotificationRead);
 const readIds=new Set(notificationRead.ids);
 const dismissedIds=new Set(notificationRead.dismissed);
 const alerts=resultHistory.filter(alert=>!dismissedIds.has(alert.id));
 const unread=new Set(alerts.filter(alert=>alert.settledAt>notificationRead.before&&!readIds.has(alert.id)).map(alert=>alert.id));
 const unreadResults=unread.size>0;
 const requestId=useRef(0);
 const contentScroll=useRef(null);
 const notificationReturn=useRef(null);
 const {dragging,pull,pullHeight,refreshing,refreshNotice}=useAppRefresh(contentScroll);
 const entries=useMemo(()=>{
  const merged=new Map(data.entries.map(entry=>[entry.key,entry]));
  for(const entry of Object.values(tracked)){
   const archived=merged.get(entry.key);
   merged.set(entry.key,{...archived,...entry});
  }
  return [...merged.values()];
 },[data.entries,tracked]);
 const games=(data.date===date?data.games:[]).map(matchup=>{
  const saved=tracked[matchup.key];
  if(!saved)return matchup;
  const recordedGame=['final','canceled'].includes(saved.game.status)?saved.game:null;
  return {...matchup,...recordedGame,analysis:{...matchup.analysis,
   team:saved.team??matchup.analysis.team,player:saved.player??matchup.analysis.player}};
 });
 const savedMatchup=tracked[gameKey];
 const game=games.find(g=>g.key===gameKey)??(savedMatchup?.date===date?{
  ...savedMatchup.game,analysis:{...analyze(savedMatchup.game,[],{}),team:savedMatchup.team,player:savedMatchup.player},
 }:null);
 const dates=useMemo(()=>{
  const defaultStart=shift(data.today,-1);
  const start=date<defaultStart||date>shift(defaultStart,6)?shift(date,-2):defaultStart;
  return Array.from({length:7},(_,i)=>shift(start,i));
 },[date,data.today]);
 const updateAddress=(nextDate,nextView,nextGame,nextTab,follow)=>{
   const params=new URLSearchParams();
   if(!follow||nextView!=='schedule'||nextGame)params.set('date',nextDate);
   if(nextView!=='schedule')params.set('view',nextView);
   if(nextGame)params.set('game',nextGame);
   if(nextGame&&nextTab!=='prediction')params.set('tab',nextTab);
   window.history.replaceState(null,'',params.size?'/?'+params.toString():'/');
 };
 async function readDate(nextDate){
   const id=++requestId.current;
   setError('');
   try{
    const response=await fetch('/api/board?date='+nextDate);
    if(!response.ok)throw new Error();
    const payload=await response.json();
    if(id===requestId.current)setData(payload);
    try{localStorage.setItem(snapshotKey+nextDate,JSON.stringify(payload));}catch{}
   }catch{
    if(id!==requestId.current)return;
    try{const saved=localStorage.getItem(snapshotKey+nextDate);if(saved){setData(JSON.parse(saved));return;}}catch{}
    setError('This date is unavailable offline or the schedule could not be loaded.');
   }
 }
 function choose(nextDate,nextView=view,nextGame=null,nextTab='prediction',follow=followSlate){
  setDate(nextDate);setView(nextView);setGameKey(nextGame);setGameTab(nextTab);setFollowSlate(follow);
  updateAddress(nextDate,nextView,nextGame,nextTab,follow);
  if(nextDate!==data.date)readDate(nextDate);
 }
 function chooseSlate(d=slateDate()) {
  choose(d,'schedule',null,'prediction',d===slateDate());
 }
 async function refresh(target=date, user=false) {
  if(!navigator.onLine)return;
  if(user){setBusy(true);setError('');}
  try {
   if(data.canRefresh&&target>=shift(data.today,-1)&&target<=shift(data.today,7)) await fetch('/api/sync?date='+target,{method:'POST'});
   await readDate(target);
  }catch{if(user)setError('Live updates are unavailable. Saved data is still visible.');}
  finally{if(user)setBusy(false);}
 }
 useEffect(()=>{
   try{
    const savedPrefs=localStorage.getItem('courtvision:prefs');
    if(savedPrefs)setPrefs(JSON.parse(savedPrefs));
    localStorage.setItem(snapshotKey+initial.date,JSON.stringify(initial));
   }catch{}
   const params=new URLSearchParams(location.search);
   const requested=params.get('date');
   if(requested && /^\d{4}-\d{2}-\d{2}$/.test(requested) && requested!==initial.date){
    setDate(requested);
    readDate(requested);
   }
   if(pageViews.includes(params.get('view')))setView(params.get('view'));
   if(params.has('game'))setGameKey(params.get('game'));
   if(params.has('tab'))setGameTab(params.get('tab'));
   const online=()=>{setOffline(false);readDate(new URLSearchParams(location.search).get('date')??slateDate());};
   const disconnected=()=>setOffline(true);
   const capture=(e)=>{e.preventDefault();setPrompt(e);};
   setOffline(!navigator.onLine);
   window.addEventListener('online',online);window.addEventListener('offline',disconnected);
   window.addEventListener('beforeinstallprompt',capture);
   if('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').then(()=>navigator.serviceWorker.ready).then(reg=>{
      const assets=performance.getEntriesByType('resource').map(r=>r.name).filter(u=>u.includes('/_next/static/')||u.includes('/teams/'));
      reg.active?.postMessage({type:'CACHE_VISIT',urls:['/',location.pathname+location.search,...assets]});
    }).catch(()=>{});
   }
   return ()=>{window.removeEventListener('online',online);window.removeEventListener('offline',disconnected);window.removeEventListener('beforeinstallprompt',capture);};
 },[initial]);
 useEffect(()=>{
   const read=()=>setNotificationRead(readNotificationState());
   const onStorage=(event)=>{if(event.key===notificationReadKey||event.key===null)read();};
   read();
   window.addEventListener('storage',onStorage);
   return ()=>window.removeEventListener('storage',onStorage);
 },[]);
 useEffect(()=>{
   if(contentScroll.current)contentScroll.current.scrollTop=0;
 },[view,gameKey]);
 useEffect(()=>{
   if(!followSlate||view!=='schedule'||gameKey)return;
   let timer;
   const check=()=>{
    const selected=slateDate();
    if(selected!==date)choose(selected,'schedule',null,'prediction',true);
    clearTimeout(timer);
    timer=setTimeout(check,Math.max(1,nextSlateChange()-Date.now())+100);
   };
   check();
   document.addEventListener('visibilitychange',check);
   return ()=>{clearTimeout(timer);document.removeEventListener('visibilitychange',check);};
 },[followSlate,view,gameKey,date]);
 useEffect(()=>{
   if(!navigator.onLine)return;
   const timer=setInterval(()=>readDate(date),60000);
   const first=setTimeout(()=>readDate(date),6500);
   return ()=>{clearInterval(timer);clearTimeout(first);};
 },[date]);
 function changePrefs(next){setPrefs(next);try{localStorage.setItem('courtvision:prefs',JSON.stringify(next));}catch{}}
 async function install(){
  if(prompt){await prompt.prompt();await prompt.userChoice;setPrompt(null);}
  else setInstallHelp(v=>!v);
 }
 const nav=[['schedule','Scores'],['calendar','Calendar'],['settings','Settings']];
 const activeSection=view==='results'?'calendar':view;
 const navigate=(target)=>target==='schedule'?chooseSlate():choose(date,target);
 const open=(key)=>choose(date,view==='results'?'results':'schedule',key);
 function openNotifications(){
  notificationReturn.current=[date,view,gameKey,gameTab,followSlate];
  choose(date,'notifications');
 }
 function closeNotifications(){
  const previous=notificationReturn.current;
  notificationReturn.current=null;
  if(previous)choose(...previous);
  else chooseSlate(followSlate?slateDate():date);
 }
 function updateNotifications(field,ids){
  const commit=()=>{
   const previous=readNotificationState(notificationRead);
   const next={...previous,[field]:[...new Set([...previous[field],...ids])]};
   try{localStorage.setItem(notificationReadKey,JSON.stringify(next));}catch{}
   setNotificationRead(next);
  };
  if(navigator.locks)navigator.locks.request(notificationReadKey,commit).catch(commit);
  else commit();
 }
 const matchupOpen=(view==='schedule'||view==='results')&&Boolean(game);
 const notificationsOpen=view==='notifications';
 return <div className={'app-shell'+(matchupOpen?' matchup-open':'')+(notificationsOpen?' notifications-open':'')}>
 <div className="app-scroll" ref={contentScroll}>
 <div className="pull-refresh" aria-hidden="true" data-dragging={dragging||undefined} data-refreshing={refreshing||undefined}
  style={{'--pull-distance':pullHeight+'px','--pull-rotation':pull*2+'deg','--pull-opacity':Math.min(1,pullHeight/42)}}>
  <Loader className="pull-spinner" size={28} strokeWidth={2.5}/>
 </div>
 <div className="sr-only" role="status">{refreshing?'Refreshing Courtvision…':''}</div>
 {!notificationsOpen&&<header className="header"><div className="header-inner"><button className="brand" aria-label="Courtvision scores" onClick={()=>chooseSlate()}><img src="/icon-192.png" alt=""/><span>Courtvision</span></button>
  <nav className="desktop-nav" aria-label="Main navigation">{nav.map(([key,label])=><button key={key} title={label} aria-label={label} aria-current={activeSection===key?'page':undefined} onClick={()=>navigate(key)}><Glyph name={key}/></button>)}</nav>
  <div className="header-actions">{offline&&<span className="offline-label">Offline</span>}<button className="icon-button notification" aria-label={unreadResults?'Notifications, unread results':'Notifications'} onClick={openNotifications}><Glyph name="notifications"/>{unreadResults&&<span className="notification-dot" aria-hidden="true"/>}</button></div>
 </div></header>}
 <main className="main">
 {refreshNotice&&<p className="help" role="status">{refreshNotice}</p>}
 {view==='schedule'&&!game&&<>
  <section className="scoreboard-head"><h1>NBA</h1></section>
  <div className="date-toolbar"><button className="date-calendar icon-button" aria-label="Open results calendar" onClick={()=>choose(date,'calendar')}><Glyph name="calendar"/></button><DateStrip dates={dates} date={date} today={data.today} onDay={chooseSlate}/></div>
  <div className="dashboard-grid"><section aria-labelledby="matchups-heading">
   <div className="section-top slate-title"><h2 id="matchups-heading">Games <span className="sr-only">on {longDate(date)}</span></h2><a className="standings-link" href="https://www.nba.com/standings" target="_blank" rel="noreferrer">Standings <Glyph name="right"/></a></div>
   {error&&<p className="help" role="status">{error}</p>}
   {games.length>0&&<div className="match-grid scoreboard-grid" style={{'--mobile-game-rows':Math.min(4,Math.ceil(games.length/2))}}>{games.map(g=><MatchCard key={g.key} game={g} onOpen={()=>open(g.key)}/>)}</div>}
   {!games.length&&!error&&<div className="panel empty">{data.date!==date?'Loading matchups…':data.verified?'No NBA games scheduled.':'The schedule is unavailable for this date.'}</div>}
   <div className="slate-tools"><a href="https://www.nba.com/schedule" target="_blank" rel="noreferrer">Official NBA &amp; ESPN Data <BadgeCheck className="glyph source-verified" fill="currentColor" strokeWidth={2}/></a>{!data.previewMode&&<button className="text-button" disabled={busy||offline} onClick={()=>refresh(date,true)}><Glyph name="refresh"/>{busy?'Updating…':'Refresh'}</button>}</div>
  </section><aside className="sidebar">
  <DataForecasts key={date} games={games} updatedAt={data.updatedAt}/>
  </aside></div>
 </>}
 {matchupOpen&&<Detail key={game.key} game={game} games={games} activeTab={gameTab} onTab={tab=>choose(date,view,game.key,tab)} onOpen={open} onClose={()=>view==='results'?choose(date,'results'):chooseSlate(followSlate?slateDate():date)} backLabel={view==='results'?'Back to date results':'Back to scoreboard'} onTrackPlayer={trackPlayer} restore={game.key===initialGame?initialRestore:null}/>}
 {view==='calendar'&&<><h1 className="sr-only">Results calendar</h1><div className="calendar-view"><Calendar date={date} today={data.today} entries={entries} onDay={d=>choose(d,'results',null,'prediction',false)}/><Tracker entries={entries} date={date}/></div></>}
 {view==='results'&&<DayResults key={date} date={date} entries={entries} games={games} tracked={tracked} hidden={matchupOpen} onBack={()=>choose(date,'calendar')} onOpen={open}/>}
 {notificationsOpen&&<Notifications alerts={alerts} unread={unread} onClose={closeNotifications} onMarkAll={()=>updateNotifications('ids',unread)}
  onClear={id=>updateNotifications('dismissed',[id])} onClearAll={()=>updateNotifications('dismissed',alerts.map(alert=>alert.id))}/>}
 {view==='settings'&&<><h1 className="sr-only">Settings</h1><Settings data={data} prefs={prefs} setPrefs={changePrefs} install={install} installable={Boolean(prompt)} message={notice} setMessage={setNotice}/></>}
 {installHelp&&<div className="panel install-help"><h3>Install from your browser</h3><p>On iPhone or iPad, open this site in Safari and use Share → Add to Home Screen. In supported desktop and Android browsers, look for Install in the address bar or browser menu.</p><button onClick={()=>setInstallHelp(false)}>Close</button></div>}
 </main>
 </div>
 <nav className="mobile-nav" aria-label="Mobile navigation">{nav.map(([key,label])=><button key={key} aria-label={label} title={label} aria-current={activeSection===key?'page':undefined} onClick={()=>navigate(key)}><Glyph name={key}/></button>)}</nav>
 </div>;
}
