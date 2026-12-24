'use strict';
const origin='https://matrix-bsd.onrender.com';
const state=document.getElementById('state');
let attempts=0;
async function connect(){
  attempts++;
  try{
    const r=await fetch(origin+'/api/version',{method:'GET',mode:'cors',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(20000)});
    if(r.ok&&r.headers.get('content-type')?.includes('application/json')){
      const data=await r.json();
      if(typeof data.version==='string'){location.replace(origin+'/');return;}
    }
  }catch{}
  if(attempts<6){if(attempts>1)state.textContent='השרת מתעורר. הכניסה תמשיך אוטומטית.';setTimeout(connect,3000)}
  else state.textContent='השרת עדיין אינו זמין. אפשר לנסות שוב באמצעות כניסה ישירה.';
}
connect();
