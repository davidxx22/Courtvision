const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' });
export const dateKey = (value = new Date()) => formatter.format(new Date(value));
export const shift = (key, days) => new Date(Date.parse(key + 'T12:00:00Z') + days * 86400000).toISOString().slice(0, 10);
const eveningCutoff = (key) => Date.parse(key + 'T20:00:00+08:00');
export function slateDate(value = new Date()) {
  const time=new Date(value);
  const today=dateKey(time);
  return time.getTime()>=eveningCutoff(today)?shift(today,1):today;
}
export const nextSlateChange = (value = new Date()) => eveningCutoff(slateDate(value));
export const dayLabel = (key, options) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...options }).format(new Date(key + 'T12:00:00Z'));
export const tipLabel = (time) => new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Manila', hour: 'numeric', minute: '2-digit' }).format(new Date(time));
export const playerPhotoUrl = id => /^\d+$/.test(id) ? 'https://a.espncdn.com/i/headshots/nba/players/full/'+id+'.png' : null;
export const matchupKey = (game) => [game.away.code, game.home.code, dateKey(game.time)].join('-');
export const average = (array) => array.length ? array.reduce((a, b) => a + b, 0) / array.length : 0;
export const round = (n) => Math.round(n * 10) / 10;
export const signed = (n) => (n > 0 ? '+' : '') + round(n);
export function summary(entries, field) {
  const states = entries.map((entry) => entry[field]?.result).filter(Boolean);
  const correct = states.filter((s) => s === 'correct').length;
  const incorrect = states.filter((s) => s === 'incorrect').length;
  return { correct, incorrect, pending: states.filter((s) => s === 'pending').length, total: correct + incorrect };
}
