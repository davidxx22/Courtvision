const statuses = {
  OUT: { mark:'O', label:'Out', tone:'out' },
  OFS: { mark:'O', label:'Out for season', tone:'out' },
  PROBABLE: { mark:'P', label:'Probable', tone:'probable' },
  QUESTIONABLE: { mark:'Q', label:'Questionable', tone:'questionable' },
  DOUBTFUL: { mark:'D', label:'Doubtful', tone:'questionable' },
  GTD: { mark:'GTD', label:'Game-time decision', tone:'neutral' },
  DTD: { mark:'DTD', label:'Day-to-day', tone:'neutral' },
  AVAILABLE: { mark:'A', label:'Available', tone:'neutral' },
};

const aliases = {
  O:'OUT', P:'PROBABLE', Q:'QUESTIONABLE', D:'DOUBTFUL', A:'AVAILABLE', ACTIVE:'AVAILABLE',
  'OUT FOR SEASON':'OFS', 'OUT FOR THE SEASON':'OFS',
  'GAME TIME DECISION':'GTD', 'DAY TO DAY':'DTD',
};

export function playerAvailability(report) {
  if (!report) return null;
  const raw = [report.statusCode, report.status].filter(Boolean);
  for (const status of raw) {
    const key = String(status).trim().toUpperCase().replace(/[-–]/g,' ').replace(/\s+/g,' ');
    const match = statuses[aliases[key]??key];
    if (match) return match;
  }
  if (report.out) return statuses.OUT;
  return raw.length ? {mark:null,label:String(report.status??report.statusCode),tone:'neutral'} : null;
}

export function canProjectPlayer(id, injuries) {
  return (injuries??[]).filter(report=>String(report.id)===String(id)).every(report=>{
    const mark=playerAvailability(report)?.mark;
    return !report.out&&(mark==='A'||mark==='P');
  });
}
