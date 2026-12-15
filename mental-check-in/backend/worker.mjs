// Cloudflare Worker: bind a D1 database as CHECKINS. No public list route.
const origin='https://mdogak.github.io';
export default {async fetch(req,env){
 const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET, PUT, OPTIONS','Access-Control-Allow-Headers':'Content-Type','Cache-Control':'no-store','Content-Type':'application/json','X-Content-Type-Options':'nosniff','Vary':'Origin'};
 const reply=(body,status=200)=>new Response(body===null?null:JSON.stringify(body),{status,headers});
 const match=new URL(req.url).pathname.match(/^\/checkin\/([0-9a-f]{64})$/);
 if(!match)return reply({error:'Not found'},404);
 if(req.headers.get('Origin')&&req.headers.get('Origin')!==origin)return reply({error:'Origin not allowed'},403);
 if(req.method==='OPTIONS')return reply(null,204);
 const id=match[1];
 try{
 if(req.method==='GET'){const row=await env.CHECKINS.prepare('SELECT payload FROM checkins WHERE id = ?').bind(id).first();return row?reply(JSON.parse(row.payload)):reply({error:'Not found'},404)}
 if(req.method==='PUT'){const raw=await req.text();if(raw.length>1024)return reply({error:'Too large'},413);let body;try{body=JSON.parse(raw)}catch{return reply({error:'Invalid JSON'},400)}
 if(!body||typeof body.iv!=='string'||typeof body.cipher!=='string'||!/^[A-Za-z0-9+/]{16}$/.test(body.iv)||!/^[A-Za-z0-9+/]+={0,2}$/.test(body.cipher)||body.cipher.length>512||body.cipher.length<24)return reply({error:'Invalid payload'},400);
 await env.CHECKINS.prepare('INSERT INTO checkins (id,payload) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').bind(id,JSON.stringify({iv:body.iv,cipher:body.cipher})).run();return reply({ok:true})}
 return reply({error:'Method not allowed'},405)
 }catch{return reply({error:'Storage unavailable'},503)}
}};
