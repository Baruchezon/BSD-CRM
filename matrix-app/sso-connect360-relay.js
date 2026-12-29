// Staged Connect360 relay. Do not attach to the production button until end-to-end parity and authorization tests pass.
async function openIndependentMatrix(sb,base='https://matrix-bsd.onrender.com'){
 if(!['https://matrix-bsd.onrender.com','https://matrix.bsd-bbi.co.il'].includes(base))throw Error('כתובת MATRIX אינה מורשית');
 const session=(await sb.auth.getSession()).data?.session;
 if(!session?.access_token)throw Error('נדרשת כניסה לקונקט 360');
 const encode=bytes=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
 const verifier=encode(crypto.getRandomValues(new Uint8Array(32)));
 const challenge=encode(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))));
 const res=await fetch(base+'/api/sso/challenge',{method:'POST',mode:'cors',credentials:'omit',headers:{'Content-Type':'application/json'},body:JSON.stringify({challenge,access_token:session.access_token}),cache:'no-store',redirect:'error'});
 if(!res.ok)throw Error('הכניסה העצמאית טרם זמינה');
 const ticket=(await res.json()).ticket;
 if(!/^[a-zA-Z0-9_-]{43}$/.test(ticket))throw Error('כרטיס כניסה לא תקין');
 const form=document.createElement('form');form.method='POST';form.action=base+'/api/sso/exchange';
 for(const [name,value] of Object.entries({ticket,verifier})){const field=document.createElement('input');field.type='hidden';field.name=name;field.value=value;form.append(field)}
 document.body.append(form);form.submit();
}
