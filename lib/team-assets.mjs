export const teamAssets = ["ATL","BKN","BOS","CHA","CHI","CLE","DAL","DEN","DET","GSW","HOU","IND","LAC","LAL","MEM","MIA","MIL","MIN","NOP","NYK","OKC","ORL","PHI","PHX","POR","SAC","SAS","TOR","UTA","WAS"];

const refreshedLogos = new Set(['BOS','CLE','DEN','MIL']);

export function teamLogoPath(code) {
 if(!teamAssets.includes(code))return null;
 return '/teams/'+code+'.png'+(refreshedLogos.has(code)?'?v=2':'');
}

export const teamColors = {
 ATL:'#c73a43', BKN:'#73777c', BOS:'#007a50', CHA:'#148598', CHI:'#ce2347', CLE:'#a32d53',
 DAL:'#1265a6', DEN:'#355b95', DET:'#1d60ae', GSW:'#245caf', HOU:'#ce2347', IND:'#b18a34',
 LAC:'#3458a5', LAL:'#8044b4', MEM:'#5278a7', MIA:'#ad274a', MIL:'#24704e', MIN:'#287c86',
 NOP:'#755536', NYK:'#ce6a24', OKC:'#087cc3', ORL:'#1376bf', PHI:'#1d65b0', PHX:'#ad5528',
 POR:'#b42e3e', SAC:'#7144a4', SAS:'#777f89', TOR:'#bd2848', UTA:'#6945a9', WAS:'#b53347',
};
