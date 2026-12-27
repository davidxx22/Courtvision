import { sync } from '../../../lib/board.mjs';
import { dateKey,shift } from '../../../lib/shared.mjs';
import { isSavedPreview } from '../../../lib/saved-preview.mjs';
export const runtime='nodejs';
export async function POST(request) {
 if(isSavedPreview()) return Response.json({error:'Live refresh is unavailable in the saved preview.'},{status:503});
 const secret=process.env.SYNC_SECRET;
 if(secret && request.headers.get('authorization')!=='Bearer '+secret) return Response.json({error:'Sync requires authorization.'},{status:401});
 const today=dateKey(), target=new URL(request.url).searchParams.get('date')??today;
 if(!/^\d{4}-\d{2}-\d{2}$/.test(target)||target<shift(today,-1)||target>shift(today,7))
   return Response.json({error:'Sync a date within the upcoming week.'},{status:400});
 return Response.json(await sync(target));
}
