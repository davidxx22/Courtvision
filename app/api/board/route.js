import { board, scheduleCounts } from '../../../lib/board.mjs';
import { slateDate } from '../../../lib/shared.mjs';
export const runtime='nodejs';
export async function GET(request) {
  const params=new URL(request.url).searchParams;
  const month=params.get('month');
  const date=month?month+'-01':params.get('date')??slateDate();
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)
    return Response.json({error:'Choose a valid date.'},{status:400});
  if(month)return Response.json(await scheduleCounts(month),{headers:{'Cache-Control':'public, max-age=300'}});
  return Response.json(await board(date),{headers:{'Cache-Control':'no-store'}});
}
