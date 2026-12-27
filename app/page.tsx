import Dashboard from './dashboard';
import { board } from '../lib/board.mjs';
import { slateDate } from '../lib/shared.mjs';
export default async function Page({searchParams}: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
 const params=await searchParams;
 const valid=typeof params.date==='string' && /^\d{4}-\d{2}-\d{2}$/.test(params.date) &&
   Number.isFinite(Date.parse(params.date)) && new Date(params.date).toISOString().slice(0,10)===params.date;
 const data=await board(valid?String(params.date):slateDate());
 return <Dashboard initial={data} initialFollowSlate={!valid} initialView={typeof params.view==="string" ? params.view : undefined} initialGame={typeof params.game==="string" ? params.game : undefined} initialTab={typeof params.tab==="string" ? params.tab : undefined} initialRestore={typeof params.restore==="string" ? params.restore : undefined}/>;
}
