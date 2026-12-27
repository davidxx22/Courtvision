const url=(process.env.APP_URL??'http://localhost:3000')+'/api/sync';
const secret=process.env.SYNC_SECRET;
const response=await fetch(url,{method:'POST',headers:secret?{Authorization:'Bearer '+secret}:{}});
console.log(response.status,await response.text());
if(!response.ok) process.exitCode=1;
