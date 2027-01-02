import { hitsStatLine, metrics } from '../lib/analysis.mjs';

export function PlayerLiveProgress({game,player,selectionPhoto,update,offline}) {
 const {stat,estimates}=player;
 const metric=stat?.metric??'pts';
 const statName=metrics[metric]?.toLowerCase();
 const range=estimates?.pts;
 const target=stat?Math.floor(stat.line)+1:range?.high;
 if(!statName||!Number.isFinite(target)||target<=0)return null;
 const currentStatus=game.status;
 const isFinal=currentStatus==='final'||player.result!=='pending'&&Number.isFinite(player.actual);
 const isLive=currentStatus==='live'&&!isFinal;
 const boxPlayer=update?.box?.find(row=>String(row.id)===String(player.id)&&row.team===player.team);
 const boxValue=boxPlayer?.[metric];
 const hasFinalBox=update?.game?.status==='final'&&Boolean(update.box);
 const current=isFinal?(Number.isFinite(player.actual)?player.actual:hasFinalBox?boxValue:null):isLive?boxValue:currentStatus==='scheduled'?0:null;
 const hasCount=Number.isFinite(current);
 const isPush=stat&&hasCount&&current===stat.line;
 const met=hasCount&&(stat?hitsStatLine(current,stat):current>=range.low&&current<=range.high);
 const beyond=hasCount&&(stat?.direction==='under'?current>stat.line:!stat&&current>range.high);
 const tone=isFinal&&hasCount?(isPush?'neutral':met?'good':'bad'):isLive?(beyond?'bad':met&&stat?.direction==='over'?'good':'neutral'):'neutral';
 const direction=stat?.direction==='under'?'Under':'Over';
 const selection=stat?`${direction} ${stat.line} ${statName}`:`${range.low}–${range.high} ${statName}`;
 const verdict=selectionPhoto&&isFinal&&hasCount&&!isPush?(met?'correct':'incorrect'):null;
 const verdictLabel=verdict==='correct'?'Hit':'Missed';
 let note='';
 if(currentStatus==='canceled')note='Game canceled';
 else if(currentStatus==='postponed')note='Game postponed';
 else if(isFinal){
  if(hasCount)note=isPush?'Final · Push':verdict?'':met?'Final · Projection hit':'Final · Projection missed';
  else if(player.result==='void'||hasFinalBox)note='Final · Did not play';
  else note=offline?'Offline · Final stats unavailable':'Waiting for the final box score';
 } else if(offline)note=selectionPhoto?'Offline · Updates paused':'Offline · Live updates paused';
 else if(update?.delayed&&(isLive||isFinal))note='Box score update delayed';
 else if(isLive&&selectionPhoto)note=hasCount?'':'Waiting for player stats';
 else if(isLive)note=!hasCount?'Live · Waiting for player stats':isPush?'Live · On the line':
  beyond?'Live · Above the line':met&&stat?.direction==='over'?'Live · Target reached':'Live · ESPN box score';
 return <div className="player-live-progress" data-tone={tone} data-live={isLive||undefined}>
  {selectionPhoto&&<div className="projection-selection">
   {selectionPhoto}
   <div className="projection-selection-copy">
    <div className="projection-selection-heading">
     <span className="projection-player-name">{player.name}</span>
     {verdict&&<span className="projection-verdict" data-verdict={verdict}>{verdictLabel}</span>}
    </div>
    <strong>{selection}</strong>
   </div>
  </div>}
  <div><span>{isFinal?'Final stat':'Game progress'}</span><span className="projection-stat-count" aria-live="polite">{hasCount?`${current} ${statName}`:'—'}</span></div>
  {hasCount&&<progress value={Math.min(current,target)} max={target} aria-label={`${player.name} · ${selection}`}
   aria-valuetext={[`${current} ${statName}`,verdict?verdictLabel:note||(isLive?'Live':'')].filter(Boolean).join('. ')}/>}
  {note&&<small>{note}</small>}
 </div>;
}
