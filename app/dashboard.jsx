'use client';

import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Bell, CalendarDays, ChevronLeft, ChevronRight, Clock3, List, RefreshCw, Settings2 } from 'lucide-react';
import { average, dateKey, dayLabel, shift, tipLabel, summary, round, signed } from '../lib/shared.mjs';
import { metrics } from '../lib/analysis.mjs';
import { teamAssets } from '../lib/team-assets.mjs';
import { playerAvailability } from '../lib/player-availability.mjs';
import './scoreboard.css';
import './player-stats.css';

const icons={schedule:List,calendar:CalendarDays,settings:Settings2,left:ChevronLeft,right:ChevronRight,bell:Bell,clock:Clock3,external:ArrowUpRight,refresh:RefreshCw};
function Glyph({name}){
 const Icon=icons[name];
 return <Icon className="glyph" aria-hidden="true" size={16} strokeWidth={1.5}/>;
}
const fmt=(key,opts)=>dayLabel(key,opts);
const longDate=(key)=>fmt(key,{weekday:'long',month:'long',day:'numeric'});
const periods=['Day','Week','Month'];
const basePrefs={ready:false,results:true,daily:true};
const snapshotKey='courtvision:board:';
const roundRecord=(stats)=>stats.total?stats.correct+'/'+stats.total:'—';
const indicators={correct:'Correct',incorrect:'Incorrect',pending:'Pending',void:'Excluded'};
const gameFilters=[['all','All games'],['live','Live'],['scheduled','Scheduled'],['final','Final']];
function status(game){
 if(game.status==='scheduled'&&Date.parse(game.time)<Date.now())return 'Awaiting result';
 return {scheduled:'Scheduled',live:'Live',final:'Final',postponed:'Postponed',canceled:'Canceled'}[game.status]??game.status;
}
function Logo({team,small=false}) {
 return <span className={'team-logo'+(small?' small':'')}>{teamAssets.includes(team.code)?<img src={'/teams/'+team.code+'.png'} alt="" />:<b>{team.code}</b>}</span>;
}
function TeamRow({team}) {
 return <div className="team-row"><Logo team={team}/><div><strong>{team.nickname}</strong><small>{team.code}{team.record?' · '+team.record:''}</small></div>{team.score!==null&&Number.isFinite(team.score)&&<span className="team-score">{team.score}</span>}</div>;
}
function ScoreTeam({team,winner=false}) {
 const hasScore=Number.isFinite(team.score);
 return <span className={'score-team'+(hasScore?' scored':'')+(winner?' score-winner':'')}>
  <Logo team={team}/>
  <span className="score-team-name">{team.record&&<span className="score-record">{team.record}</span>}<strong>{team.nickname}</strong></span>
  {hasScore&&<b>{team.score}</b>}
 </span>;
}
function winnerCode(game) {
 if(game.status!=='final'||!Number.isFinite(game.away.score)||!Number.isFinite(game.home.score)||game.away.score===game.home.score) return null;
 return game.away.score>game.home.score?game.away.code:game.home.code;
}
function MatchCard({game,onOpen}) {
 const {team,player}=game.analysis;
 const winner=winnerCode(game);
 const accessibleDetails=Number.isFinite(game.away.score)&&Number.isFinite(game.home.score)
  ? [status(game),game.away.nickname+' '+game.away.score,game.home.nickname+' '+game.home.score]
  : [tipLabel(game.time)+' PHT',status(game),...[game.away,game.home].filter(t=>t.record).map(t=>t.nickname+' '+t.record)];
 return <article className="match-card scoreboard-card">
  <button className="score-open" onClick={onOpen} aria-label={'View '+game.away.nickname+' at '+game.home.nickname+' matchup. '+accessibleDetails.join(', ')}>
   <span className="score-meta"><span className={'status '+game.status}><i/>{status(game)}</span><span>{tipLabel(game.time)} <small>PHT</small></span></span>
   <span className="score-teams"><ScoreTeam team={game.away} winner={winner===game.away.code}/><ScoreTeam team={game.home} winner={winner===game.home.code}/></span>
   <span className={'score-action'+(team||player?' has-preview':'')}>
    {team&&<span><b><span className="forecast-team-name">{team.name}</span><span className="forecast-team-code">{team.code}</span> {team.probability}%</b><small>Forecast</small></span>}
    {player&&<span><b>{player.estimates.pts.low}–{player.estimates.pts.high} pts</b><small>{player.name}</small></span>}
    {!team&&!player&&<b>Matchup details</b>}
    <Glyph name="right"/>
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
 },[active]);
 return <nav ref={strip} className="game-strip" aria-label="Games on this date">
  {games.map(g=><button key={g.key} aria-current={g.key===active?'true':undefined} onClick={()=>onOpen(g.key)}>
   <span><Logo team={g.away} small/>{g.away.code}<span className="strip-at">@</span>{g.home.code}<Logo team={g.home} small/></span>
   <small>{g.status==='final'&&Number.isFinite(g.away.score)&&Number.isFinite(g.home.score)?'Final · '+g.away.score+'–'+g.home.score:status(g)+' · '+tipLabel(g.time)}</small>
  </button>)}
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
function Tracker({entries,date,onCalendar}) {
 const [period,setPeriod]=useState('Day');
 const anchor=new Date(date+'T12:00:00Z').getUTCDay();
 const weekStart=shift(date,-((anchor+6)%7));
 const filtered=entries.filter(e=>period==='Day'?e.date===date:period==='Week'? e.date>=weekStart&&e.date<=shift(weekStart,6):e.date.slice(0,7)===date.slice(0,7));
 const team=summary(filtered,'team'), player=summary(filtered,'player');
 return <section className="panel tracker">
  <h2>Forecast accuracy</h2>
  <div className="segmented">{periods.map(p=><button key={p} aria-pressed={p===period} onClick={()=>setPeriod(p)}>{p}</button>)}</div>
  {[['Team winners',team],['Player ranges',player]].map(([label,x])=><div className="result-block" key={label}><div className="result-name"><span>{label}</span><strong>{roundRecord(x)}</strong></div><small>{x.total?x.correct+' correct · '+x.incorrect+' incorrect': 'No verified results'}{x.pending?' · '+x.pending+' pending':''}</small></div>)}
  <button onClick={onCalendar} className="calendar-link"><Glyph name="calendar"/> Results calendar <Glyph name="right"/></button>
 </section>;
}
function Calendar({date,entries,onDay,onOpen}) {
 const [month,setMonth]=useState(date.slice(0,7));
 useEffect(()=>setMonth(date.slice(0,7)),[date]);
 const first=month+'-01', start=new Date(first+'T12:00Z').getUTCDay();
 const days=Number(shift(new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5)),1,12)).toISOString().slice(0,10),-1).slice(-2));
 const offset=(start+6)%7;
 const monthMove=(value)=>setMonth(new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5))-1+value,1,12)).toISOString().slice(0,7));
 const selections=entries.filter(e=>e.date===date);
 return <div className="calendar-view"><section className="panel calendar-panel">
  <div className="calendar-head"><h2>{fmt(first,{month:'long',year:'numeric'})}</h2><div className="calendar-controls"><button className="icon-button" aria-label="Previous month" onClick={()=>monthMove(-1)}><Glyph name="left"/></button><button className="icon-button" aria-label="Next month" onClick={()=>monthMove(1)}><Glyph name="right"/></button></div></div>
  <div className="calendar-grid">{['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(word=><div className="weekday" key={word}>{word}</div>)}{Array.from({length:offset},(_,i)=><div className="calendar-pad" key={'pad'+i}/>)}{Array.from({length:days},(_,i)=>{
   const key=shift(first,i), list=entries.filter(e=>e.date===key), t=summary(list,'team'), p=summary(list,'player');
   const line=(label,short,x)=> (x.total||x.pending)? <span title={label+' '+(x.total?roundRecord(x):'pending')} className={x.total?(x.correct===x.total?'good':x.correct===0?'bad':'mixed'):'muted'}>{short} {x.total?roundRecord(x):'…'}{x.total&&x.pending?' ·':''}</span>:null;
   return <button className={'day-cell'+(key===date?' selected':'')} aria-pressed={key===date} key={key} onClick={()=>onDay(key)}><b>{i+1}</b>{line('Teams','T',t)}{line('Players','P',p)}</button>;
  })}</div><div className="legend"><span>T · Team winners</span><span>P · Player points ranges</span><span>… · Pending</span></div>
 </section><section className="panel selected-results"><h2>{longDate(date)}</h2>{!selections.length&&<p>No recorded forecasts for this date.</p>}{selections.map(e=><button className="result-row" key={e.key} onClick={()=>onOpen(e.key)}><span><strong>{e.game.away.code} @ {e.game.home.code}</strong><small>{e.team?'Team '+indicators[e.team.result]:'Team unavailable'} · {e.player?'Player '+indicators[e.player.result]:'Player unavailable'}</small></span><Glyph name="right"/></button>)}</section></div>;
}

const historyMetrics = { ...metrics, ptsAst:'Points + assists', rebAst:'Rebounds + assists' };
function historyValue(game, metric) {
 if(metric==='ptsAst') return game.pts+game.ast;
 if(metric==='rebAst') return game.reb+game.ast;
 return game[metric];
}
function Chart({player,metric,milestone=null,range=null}) {
 const name=historyMetrics[metric];
 const rows=[...player.logs].reverse().map(game=>{
  const value=historyValue(game,metric);
  const date=fmt(dateKey(game.time),{month:'numeric',day:'numeric'});
  const match=range?value>=range.low&&value<=range.high:milestone!==null?value>=milestone:null;
  return {game,value,date,match};
 });
 if(!rows.length) return <p className="help">No verified appearances for this chart.</p>;
 const averageValue=round(average(rows.map(row=>row.value)));
 const matches=rows.filter(row=>row.match).length;
 const hasBenchmark=range!==null||milestone!==null;
 const matchedLabel=range?'In range':'Reached';
 const outsideLabel=range?'Outside range':'Below milestone';
 const peak=Math.max(1,...rows.map(row=>row.value),range?.high??0,milestone??0);
 const step=Math.ceil(peak*1.12/4);
 const limit=step*4;
 const scale=(value)=>100*value/limit+'%';
 return <section className="history-chart" aria-label={name+' game history'}>
  <h4>Last {rows.length} games <span>·</span> {name}</h4>
  <p className="history-summary">{hasBenchmark&&<>{matches} {matchedLabel.toLowerCase()} · {rows.length-matches} {outsideLabel.toLowerCase()} · </>}{averageValue} average</p>
  <div className="history-plot" aria-hidden="true">
   <div className="history-axis">{[4,3,2,1,0].map(tick=><span key={tick}>{tick*step}</span>)}</div>
   <div className="history-grid" style={{'--bar-count':rows.length}}>
    {range&&<div className="history-band" style={{bottom:scale(range.low),height:scale(range.high-range.low)}}/>}
    {milestone!==null&&<div className="history-line" style={{bottom:scale(milestone)}}/>}
    {rows.map(({game,value,match})=><div className="history-column" key={game.id}><div className={'history-bar '+(match===null?'':match?'within':'outside')} style={{height:scale(value)}}><b>{round(value)}</b></div></div>)}
   </div>
   <div className="history-dates" style={{'--bar-count':rows.length}}>{rows.map(({game,date})=><small key={game.id}>{date}<br/><strong>{game.opponent}</strong></small>)}</div>
  </div>
  {hasBenchmark&&<div className="history-legend"><span><i className="within"/>{matchedLabel}</span><span><i className="outside"/>{outsideLabel}</span><span><i className={range?'band':'line'}/>{range?'Projection '+range.low+'–'+range.high:'Chart milestone '+milestone}</span></div>}
  <details className="history-disclosure"><summary>Game-by-game values</summary>
   <table><thead><tr><th>Date (PHT)</th><th>Opponent</th><th>Value</th>{hasBenchmark&&<th>Result</th>}</tr></thead>
   <tbody>{rows.map(({game,value,date,match})=><tr key={game.id}><td>{date}</td><td>{game.opponent}</td><td>{round(value)}</td>{hasBenchmark&&<td className={match?'good':'bad'}>{match?matchedLabel:outsideLabel}</td>}</tr>)}</tbody></table>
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
function ReportTime({time}) {
 return time?<p className="help">Checked {fmt(dateKey(time),{month:'short',day:'numeric'})} at {tipLabel(time)} PHT · ESPN</p>:null;
}
function PlayerProjection({game,player}) {
 const [metric,setMetric]=useState('pts');
 if(!player) return <section className="panel stat-panel"><div className="section-label">Player projection</div><h2>Projection unavailable</h2><p className="help">At least five recent verified appearances are needed to forecast a player’s performance.</p></section>;
 const range=player.estimates[metric];
 const opponent=player.team===game.home.code?game.away:game.home;
 const availability=game.analysis.injuries?.find(item=>String(item.id)===String(player.id));
 const listedStatus=playerAvailability(availability);
 return <section className="panel stat-panel player-projection">
  <div className="section-label">Player projection</div>
  <h2 className="player-with-badge">{player.name} <AvailabilityBadge report={availability}/></h2>
  <div className="projection-headline">{range.low}–{range.high} {metrics[metric].toLowerCase()}</div>
  <div className="projection-context">{game.away.code} at {game.home.code} · {tipLabel(game.time)} PHT</div>
  {listedStatus?.tone==='out'&&player.result==='pending'&&<p className="projection-availability-note">{listedStatus.label} in the latest saved report. The recorded projection is shown for reference.</p>}
  <p>{player.why}</p>
  <div className="projection-facts">
   <span>{round(average(player.logs.map(g=>g[metric])))} recent {metrics[metric].toLowerCase()} / game</span>
   <span>{player.min} min / game</span>
   <span>{player.vsCount?player.vsCount+' vs. '+opponent.code:'No recent games vs. '+opponent.code}</span>
  </div>
  <div className="projection-metrics" aria-label="Projection statistic">{Object.keys(player.estimates).map(key=><button key={key} aria-pressed={metric===key} onClick={()=>setMetric(key)}>{metrics[key]}</button>)}</div>
  <Chart player={player} metric={metric} range={range}/>
  <details className="history-disclosure projection-disclosure"><summary>Full breakdown</summary>
   <p>Projection center {range.center} {metrics[metric].toLowerCase()}. The range reflects variation across {player.logs.length} verified appearances and uses recent games against {opponent.nickname} when available.</p>
   <p>The chart compares completed games with the displayed projection range. The calendar scores the points range.</p>
   {listedStatus&&<p>Availability report · {listedStatus.label}{availability.reason?' · '+availability.reason:''}.</p>}
  </details>
  {player.result!=='pending'&&<p className={player.result==='correct'?'good':'muted'}>{indicators[player.result]}{player.actual!==null&&player.actual!==undefined?' · '+player.actual+' points':''}</p>}
 </section>;
}
const statGroups={
 'Box score':[['games','G','Games in sample'],['pts','PTS','Points'],['reb','REB','Rebounds'],['ast','AST','Assists'],['min','MIN','Minutes']],
 'Defense & TO':[['stl','STL','Steals'],['blk','BLK','Blocks'],['to','TO','Turnovers']],
 'Shooting':[['fg','FG%','Field goal percentage'],['threePct','3P%','Three-point percentage'],['threeMade','3PM','Three-pointers made'],['ft','FT%','Free throw percentage']],
};
const rosterValue=(player,key)=>key==='games'?player.logs.length:player[key]??player.advanced?.[key]??null;

function PlayerPhoto({id,name}) {
 const [failed,setFailed]=useState(false);
 const initials=name.trim().split(/\s+/).slice(0,2).map(word=>word[0]).join('').toUpperCase();
 return <span className="roster-photo" aria-hidden="true">
  {failed||!/^\d+$/.test(id)?initials:<img src={'https://a.espncdn.com/i/headshots/nba/players/full/'+id+'.png'} alt="" loading="lazy" referrerPolicy="no-referrer" onError={()=>setFailed(true)}/>}
 </span>;
}
function AvailabilityReport({items,available,time,heading='Player availability'}) {
 return <section className="panel stat-panel availability">
  <h3>{heading}</h3>
  {items.length?<ul className="availability-list">{items.map(p=>{
   const status=playerAvailability(p);
   return <li key={p.id}><span><strong>{p.name}</strong><small>{[p.team,p.reason].filter(Boolean).join(' · ')}</small></span>
    <span className="reported-status"><AvailabilityBadge report={p}/><span aria-hidden={Boolean(status?.mark)}>{status?.label??'Status unavailable'}</span></span></li>;
  })}</ul>:<p className="help">{available?'No players listed for this selection.':'A recent availability report is unavailable.'}</p>}
  <ReportTime time={time}/>
 </section>;
}
function PlayerStats({game}) {
 const [metric,setMetric]=useState('pts');
 const [sort,setSort]=useState('pts');
 const [group,setGroup]=useState('Box score');
 const [filter,setFilter]=useState('all');
 const [view,setView]=useState('Stats');
 const [selected,setSelected]=useState(null);
 const [threshold,setThreshold]=useState('');
 const key='courtvision:milestone:'+game.key;
 useEffect(()=>{try{setThreshold(localStorage.getItem(key)??'');}catch{}},[key]);
 const teamOptions=[game.away,game.home];
 const report=game.analysis.injuries;
 const reportedById=new Map((report??[]).map(item=>[String(item.id),item]));
 const activeTeam=teamOptions.find(team=>team.code===filter);
 const shownReports=(report??[]).filter(item=>!activeTeam||item.team?.toLowerCase()===activeTeam.name.toLowerCase()||
   game.analysis.players.some(player=>player.team===filter&&String(player.id)===String(item.id)));
 const list=game.analysis.players.filter(p=>filter==='all'||p.team===filter)
  .sort((a,b)=>(rosterValue(b,sort)??-Infinity)-(rosterValue(a,sort)??-Infinity)||b.min-a.min);
 const limit=threshold!==''?Number(threshold):null;
 const columns=statGroups[group];
 return <section className="player-directory" aria-labelledby="player-directory-title">
  <div className="section-top directory-header"><h2 id="player-directory-title">Player stats</h2><span className="section-label">Recent box scores</span></div>
  <div className="directory-controls">
   <div className="directory-toggle" role="group" aria-label="Team filter"><button aria-pressed={filter==='all'} onClick={()=>setFilter('all')}>Both teams</button>{teamOptions.map(t=><button key={t.code} aria-pressed={filter===t.code} onClick={()=>setFilter(t.code)}><Logo team={t} small/>{t.code}</button>)}</div>
   <div className="directory-toggle" role="group" aria-label="Player view">{['Stats','Availability'].map(item=><button key={item} aria-pressed={view===item} onClick={()=>setView(item)}>{item}</button>)}</div>
  </div>
  {view==='Availability'?<AvailabilityReport items={shownReports} available={report!==null} time={game.analysis.injuryAt}/>:<>
   <div className="stat-toolbar"><div className="directory-toggle" role="group" aria-label="Stat category">{Object.keys(statGroups).map(item=><button key={item} aria-pressed={group===item} onClick={()=>{setGroup(item);setSort(item==='Box score'?'pts':statGroups[item][0][0]);}}>{item}</button>)}</div></div>
   {report?.length>0&&<div className="availability-key" aria-hidden="true"><span><AvailabilityBadge report={{status:'Out'}}/> Out</span><span><AvailabilityBadge report={{status:'Probable'}}/> Probable</span><span><AvailabilityBadge report={{status:'Questionable'}}/> Questionable</span></div>}
   <p className="help directory-notice">{report===null?'Availability report unavailable for this matchup.':'A player without a badge has no listed status.'} Averages cover the recent games shown in G.</p>
   {list.length?<table className="roster-table">
    <thead><tr><th scope="col">Player</th>{columns.map(([id,short,label])=><th scope="col" key={id} aria-sort={sort===id?'descending':undefined}><button title={label} aria-pressed={sort===id} onClick={()=>setSort(id)}>{short}</button></th>)}</tr></thead>
    <tbody>{list.map(player=>{
     const id=player.team+':'+player.id;
     const open=selected===id;
     return <Fragment key={id}>
      <tr className="roster-row"><th scope="row"><button className="roster-player" aria-expanded={open} onClick={()=>setSelected(open?null:id)}>
       <PlayerPhoto id={player.id} name={player.name}/>
       <span className="roster-identity"><span className="player-with-badge"><span>{player.name}</span><AvailabilityBadge report={reportedById.get(String(player.id))}/></span><small>{[player.team,player.pos,player.jersey?'#'+player.jersey:null].filter(Boolean).join(' · ')}</small></span>
      </button></th>
      {columns.map(([stat])=>{const value=rosterValue(player,stat);return <td key={stat} className={sort===stat?'sorted-stat':undefined}>{Number.isFinite(value)?(stat==='games'?value:value.toFixed(1)):'—'}</td>;})}</tr>
      {open&&<tr className="roster-chart"><td colSpan={columns.length+1}><div className="panel projection-chart"><div className="section-top"><h3>{player.name}</h3><select aria-label="Player statistic" value={metric} onChange={e=>setMetric(e.target.value)}>{Object.entries(historyMetrics).map(([k,v])=><option value={k} key={k}>{v}</option>)}</select></div>
       <label className="milestone">Chart milestone <input type="number" min="0" max="150" step="any" value={threshold} placeholder="Optional" onChange={e=>{const v=e.target.value;if(v===''||Number(v)>=0&&Number(v)<=150){setThreshold(v);try{localStorage.setItem(key,v);}catch{}}}}/></label>
       <Chart player={player} metric={metric} milestone={limit}/>
      </div></td></tr>}
     </Fragment>;
    })}</tbody>
   </table>:<p className="empty">Verified player logs are unavailable for this selection. Check Availability for listed players.</p>}
   <ReportTime time={game.analysis.injuryAt}/>
  </>}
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
function Detail({game,games,onOpen,onClose}) {
 const [tab,setTab]=useState('Game');
 const {team,player}=game.analysis;
 return <section className="detail-view">
 <div className="detail-navigation"><button className="back-button" onClick={onClose}><Glyph name="left"/> Scoreboard</button><span>{longDate(dateKey(game.time))} · PHT</span></div>
 <GameStrip games={games} active={game.key} onOpen={onOpen}/>
 <div className="panel detail-head"><TeamRow team={game.away}/><div><div className="section-label">{status(game)}</div><h2>{Number.isFinite(game.away.score)&&Number.isFinite(game.home.score)?game.away.score+' – '+game.home.score:tipLabel(game.time)+' PHT'}</h2><p>{game.venue??'NBA matchup'}</p></div><TeamRow team={game.home}/></div>
 <div className="tabs">{['Game','Team stats','Player stats'].map(t=><button key={t} aria-pressed={tab===t} onClick={()=>setTab(t)}>{t}</button>)}</div>
 {tab==='Game'&&<div className="detail-panels game-analysis"><section className="panel stat-panel"><div className="section-label">Team forecast</div><h2>{team?team.name+' · '+team.probability+'%':'Forecast unavailable'}</h2>{team?<><ul>{team.why.map(x=><li key={x}>{x}</li>)}</ul><p className="help">Estimated probability from the team model. Lineup changes can shift the matchup.</p>{team.result!=='pending'&&<p className={team.result==='correct'?'good':'bad'}>{indicators[team.result]} · Winner {team.actual??'unavailable'}</p>}</>:<p className="help">A forecast requires five verified recent games per team and a pre-tipoff snapshot.</p>}</section>
 <PlayerProjection game={game} player={player}/>
 <AvailabilityReport items={game.analysis.injuries??[]} available={game.analysis.injuries!==null} time={game.analysis.injuryAt}/></div>}
 {tab==='Team stats'&&<TeamStats game={game}/>}
 {tab==='Player stats'&&<PlayerStats game={game}/>}
 <div className="sources"><a href={game.url} target="_blank" rel="noreferrer">{game.source} <Glyph name="external"/></a><a href="https://official.nba.com/nba-injury-report-2026-27-season/" target="_blank" rel="noreferrer">Official injury reports <Glyph name="external"/></a>{game.lockedAt&&<span>Forecast recorded {tipLabel(game.lockedAt)} PHT on {fmt(dateKey(game.lockedAt),{month:'short',day:'numeric'})}</span>}</div>
 </section>;
}
function Settings({data,prefs,setPrefs,install,installable,message,setMessage}) {
 const [enabled,setEnabled]=useState(false);
 useEffect(()=>{
   if('serviceWorker' in navigator) navigator.serviceWorker.getRegistration().then(r=>r?.pushManager?.getSubscription()).then(s=>setEnabled(Boolean(s))).catch(()=>{});
 },[]);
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
  <p>{data.previewMode?'Push notifications are unavailable in the saved preview.':!data.pushKey?'Push keys need to be configured on the server before notifications can be enabled.':'Choose which NBA updates this device receives.'}</p>
  {Object.entries({ready:'New forecasts',results:'Verified team and player results',daily:'Daily results summary'}).map(([key,label])=><label className="setting-row" key={key}>{label}<input type="checkbox" checked={prefs[key]} onChange={e=>{const next={...prefs,[key]:e.target.checked};setPrefs(next);if(enabled)subscription(true,next);}}/></label>)}
  <button className="primary" onClick={()=>subscription(!enabled)} disabled={!data.pushKey}>{enabled?'Disable push notifications':'Enable push notifications'}</button>{message&&<p role="status" className="help">{message}</p>}
 </section><section className="panel stat-panel"><div className="section-label">Home screen</div><h2>Install Courtvision</h2><p>Open saved schedules and analyses from your home screen. Previously viewed data remains available offline.</p><button className="primary" onClick={install}>{installable?'Install app':'Show install instructions'}</button></section></div>;
}

export default function Dashboard({initial,initialView,initialGame}) {
 const [data,setData]=useState(initial), [date,setDate]=useState(initial.date), [view,setView]=useState(['calendar','settings'].includes(initialView)?initialView:'schedule');
 const [gameKey,setGameKey]=useState(typeof initialGame==='string'?initialGame:null);
 const [gameFilter,setGameFilter]=useState('all');
 const [offline,setOffline]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [prefs,setPrefs]=useState(basePrefs),[prompt,setPrompt]=useState(null),[notice,setNotice]=useState(''),[installHelp,setInstallHelp]=useState(false);
 const requestId=useRef(0);
 const games=data.date===date?data.games:[];
 const game=games.find(g=>g.key===gameKey);
 const dates=useMemo(()=>{
  const defaultStart=shift(data.today,-1);
  const start=date<defaultStart||date>shift(defaultStart,6)?shift(date,-2):defaultStart;
  return Array.from({length:7},(_,i)=>shift(start,i));
 },[date,data.today]);
 const updateAddress=(nextDate,nextView,nextGame)=>{
   const params=new URLSearchParams({date:nextDate});
   if(nextView!=='schedule')params.set('view',nextView);
   if(nextGame)params.set('game',nextGame);
   window.history.replaceState(null,'','/?'+params.toString());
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
 function choose(nextDate,nextView=view,nextGame=null){
  if(nextDate!==date)setGameFilter('all');
  setDate(nextDate);setView(nextView);setGameKey(nextGame);updateAddress(nextDate,nextView,nextGame);
  if(nextDate!==data.date)readDate(nextDate);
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
   if(['calendar','settings'].includes(params.get('view')))setView(params.get('view'));
   if(params.has('game'))setGameKey(params.get('game'));
   const online=()=>{setOffline(false);readDate(location.search?new URLSearchParams(location.search).get('date')??initial.date:initial.date);};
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
 const hasTeam=games.filter(g=>g.analysis.team).length;
 const hasPlayer=games.filter(g=>g.analysis.player).length;
 const gamesByStatus=games.reduce((groups,g)=>{(groups[g.status]??=[]).push(g);return groups;},{});
 const visibleGames=gameFilter==='all'?games:gamesByStatus[gameFilter]??[];
 const recent=[...data.entries].filter(e=>[e.team,e.player].some(x=>['correct','incorrect'].includes(x?.result)))
   .sort((a,b)=>Date.parse(b.game.time)-Date.parse(a.game.time)).slice(0,4);
 const nav=[['schedule','Scores'],['calendar','Calendar'],['settings','Settings']];
 const open=(key)=>choose(date,'schedule',key);
 return <>
 <header className="header"><div className="header-inner"><button className="brand" onClick={()=>choose(date,'schedule')}><img src="/icon-192.png" alt=""/><span>Courtvision</span></button>
  <nav className="desktop-nav" aria-label="Main navigation">{nav.map(([key,label])=><button key={key} aria-current={view===key?'page':undefined} onClick={()=>choose(date,key)}><Glyph name={key}/>{label}</button>)}</nav>
  <div className="header-actions"><span className={'feed-pill '+(data.active&&!offline?'live-pill':'')}><i/>{offline?'Offline':data.previewMode?'Saved preview':data.active?'Live feed':data.updatedAt?'Saved data':'Data unavailable'}</span><button className="icon-button notification" aria-label="Notification settings" onClick={()=>choose(date,'settings')}><Glyph name="bell"/></button></div>
 </div></header>
 <main className="main">
 {view==='schedule'&&!game&&<>
  <section className="scoreboard-head"><h1>NBA scoreboard</h1><div className="scoreboard-time"><Glyph name="clock"/> Philippine time</div></section>
  <div className="date-toolbar"><DateStrip dates={dates} date={date} today={data.today} onDay={d=>choose(d,'schedule')}/>
  <div className="date-actions"><button className="icon-button" aria-label="Previous day" onClick={()=>choose(shift(date,-1),'schedule')}><Glyph name="left"/></button><button className="icon-button" aria-label="Next day" onClick={()=>choose(shift(date,1),'schedule')}><Glyph name="right"/></button></div></div>
  <div className="dashboard-grid"><section aria-labelledby="matchups-heading">
   <div className="section-top slate-title"><div><h2 id="matchups-heading">{longDate(date)}</h2><p>{games.length} {games.length===1?'game':'games'}{gamesByStatus.live?.length?' · '+gamesByStatus.live.length+' live':''}</p></div>{!data.previewMode&&<button className="text-button" disabled={busy||offline} onClick={()=>refresh(date,true)}><Glyph name="refresh"/>{busy?'Updating…':'Refresh'}</button>}</div>
   {games.length>0&&<div className="score-filters" role="group" aria-label="Filter games by status">{gameFilters.map(([value,label])=><button key={value} aria-pressed={gameFilter===value} onClick={()=>setGameFilter(value)}>{label}<span>{value==='all'?games.length:gamesByStatus[value]?.length??0}</span></button>)}</div>}
   {error&&<p className="help" role="status">{error}</p>}
   <div className="match-grid scoreboard-grid">{visibleGames.map(g=><MatchCard key={g.key} game={g} onOpen={()=>open(g.key)}/>)}</div>
   {games.length>0&&!visibleGames.length&&<div className="panel empty" role="status">No {gameFilter==='final'?'final':gameFilter} games on this date.</div>}
   {!games.length&&!error&&<div className="panel empty">{data.date!==date?'Loading matchups…':data.verified?'No NBA games scheduled in Philippine time.':'The schedule is unavailable for this date.'}</div>}
  </section><aside className="sidebar"><Tracker entries={data.entries} date={date} onCalendar={()=>choose(date,'calendar')}/>
  <section className="panel source-panel"><h3>Data & forecasts</h3><div><span>Team forecasts</span><b>{hasTeam}/{games.length}</b></div><div><span>Player projections</span><b>{hasPlayer}/{games.length}</b></div><div><span>Last update</span><b>{data.updatedAt?fmt(dateKey(data.updatedAt),{month:'short',day:'numeric'})+' · '+tipLabel(data.updatedAt):'Unavailable'}</b></div><a href="https://www.nba.com/schedule" target="_blank" rel="noreferrer">NBA official schedule <Glyph name="external"/></a></section>
  {recent.length>0&&<section className="panel selected-results"><h3>Recent results</h3>{recent.map(e=><button className="result-row" key={e.key} onClick={()=>choose(e.date,'schedule',e.key)}><span><strong>{e.game.away.code} @ {e.game.home.code}</strong><small>{e.team?'Team '+indicators[e.team.result]:'Team unavailable'} · {e.player?'Player '+indicators[e.player.result]:'Player unavailable'}</small></span><Glyph name="right"/></button>)}</section>}
  </aside></div>
 </>}
 {view==='schedule'&&game&&<Detail key={game.key} game={game} games={games} onOpen={open} onClose={()=>choose(date,'schedule')}/>}
 {view==='calendar'&&<><div className="page-title"><h1>Results calendar</h1><p>Final results by Philippine game date</p></div><Calendar date={date} entries={data.entries} onDay={(d)=>choose(d,'calendar')} onOpen={open}/></>}
 {view==='settings'&&<><div className="page-title"><h1>Settings</h1></div><Settings data={data} prefs={prefs} setPrefs={changePrefs} install={install} installable={Boolean(prompt)} message={notice} setMessage={setNotice}/></>}
 {installHelp&&<div className="panel install-help"><h3>Install from your browser</h3><p>On iPhone or iPad, open this site in Safari and use Share → Add to Home Screen. In supported desktop and Android browsers, look for Install in the address bar or browser menu.</p><button onClick={()=>setInstallHelp(false)}>Close</button></div>}
 </main><footer className="footer"><span>Courtvision</span><span>Philippine time · UTC+8</span></footer>
 <nav className="mobile-nav" aria-label="Mobile navigation">{nav.map(([key,label])=><button key={key} aria-current={view===key?'page':undefined} onClick={()=>choose(date,key)}><Glyph name={key}/>{label}</button>)}</nav>
 </>;
}
