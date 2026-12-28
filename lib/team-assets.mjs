export const teamAssets = ["ATL","BKN","BOS","CHA","CHI","CLE","DAL","DEN","DET","GSW","HOU","IND","LAC","LAL","MEM","MIA","MIL","MIN","NOP","NYK","OKC","ORL","PHI","PHX","POR","SAC","SAS","TOR","UTA","WAS"];

const refreshedLogos = new Set(['BOS','CLE','DEN','MIL']);

export function teamLogoPath(code) {
 if(!teamAssets.includes(code))return null;
 return '/teams/'+code+'.png'+(refreshedLogos.has(code)?'?v=2':'');
}
