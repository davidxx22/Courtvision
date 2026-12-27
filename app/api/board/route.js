import { board } from '../../../lib/board.mjs';
import { dateKey } from '../../../lib/shared.mjs';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(request) {
  const date=new URL(request.url).searchParams.get('date')??dateKey();
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)
    return Response.json({error:'Choose a valid date.'},{status:400});
  return Response.json(await board(date),{headers:{'Cache-Control':'no-store'}});
}
