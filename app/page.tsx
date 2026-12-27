import Dashboard from './dashboard';
import { board } from '../lib/board.mjs';
import { dateKey, shift } from '../lib/shared.mjs';
import { isSavedPreview, savedPreviewDate } from '../lib/saved-preview.mjs';
export const dynamic='force-dynamic';
export default async function Page({searchParams}: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
 const params=await searchParams;
 const today=dateKey();
 const valid=typeof params.date==='string' && /^\d{4}-\d{2}-\d{2}$/.test(params.date) &&
   Number.isFinite(Date.parse(params.date)) && new Date(params.date).toISOString().slice(0,10)===params.date;
 let data=await board(valid?String(params.date):isSavedPreview()?savedPreviewDate:today);
 if(!valid&&!data.games.length){const next=await board(shift(today,1));if(next.games.length)data=next;}
 return <Dashboard initial={data} initialView={typeof params.view==="string" ? params.view : undefined} initialGame={typeof params.game==="string" ? params.game : undefined} initialTab={typeof params.tab==="string" ? params.tab : undefined}/>;
}
