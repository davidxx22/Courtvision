import { trackedResults } from '../../../lib/board.mjs';

export const runtime='nodejs';

export async function GET(request) {
 const params=new URL(request.url).searchParams;
 const date=params.get('date');
 const keys=params.getAll('game');
 const playerKeys=new Set(params.getAll('box'));
 const teams=/^[A-Z]{2,3}-[A-Z]{2,3}$/;
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date??'')||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date||
   !keys.length||keys.length>16||keys.some(key=>!key.endsWith('-'+date)||!teams.test(key.slice(0,-11)))||
   [...playerKeys].some(key=>!keys.includes(key)))return Response.json({error:'Choose valid matchups.'},{status:400});
 const includeLive=params.get('live')==='1';
 const results=await trackedResults(date,new Set(keys),playerKeys,includeLive);
 return Response.json(results,{headers:{'Cache-Control':'no-store'}});
}
