import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

// Called exclusively by the server scheduler with a private random secret.
Deno.serve(async req => {
  const url=Deno.env.get('SUPABASE_URL'), key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) return new Response('Not configured', {status:503});
  const db=createClient(url,key,{auth:{persistSession:false}});
  let {data:internal,error:internalError}=await db.from('esc_push_internal').select('dispatch_secret,vapid_public,vapid_private').eq('singleton',true).single();
  if(internalError || !internal) return new Response('Not configured',{status:503});
  const given=req.headers.get('x-esc-push-secret')||'';
  const expected=internal.dispatch_secret as string;
  let mismatch=given.length^expected.length;
  for(let i=0;i<expected.length;i++) mismatch|=expected.charCodeAt(i)^(given.charCodeAt(i)||0);
  if(mismatch!==0) return new Response('Forbidden',{status:403});
  if(!internal.vapid_public || !internal.vapid_private){
    const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
    const pub=await crypto.subtle.exportKey('jwk',keys.publicKey),priv=await crypto.subtle.exportKey('jwk',keys.privateKey);
    if(!pub.x||!pub.y||!priv.d) return new Response('Key generation failed',{status:503});
    const decode=(v:string)=>Uint8Array.from(atob(v.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-v.length%4)%4)),c=>c.charCodeAt(0));
    const bytes=new Uint8Array(65);bytes[0]=4;bytes.set(decode(pub.x),1);bytes.set(decode(pub.y),33);
    const publicKey=btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
    const saved=await db.from('esc_push_internal').update({vapid_public:publicKey,vapid_private:priv.d}).eq('singleton',true).is('vapid_public',null);
    if(saved.error) return new Response('Key initialization failed',{status:503});
    const loaded=await db.from('esc_push_internal').select('dispatch_secret,vapid_public,vapid_private').eq('singleton',true).single();
    if(loaded.error||!loaded.data?.vapid_public||!loaded.data?.vapid_private) return new Response('Key unavailable',{status:503});
    internal=loaded.data;
  }
  webpush.setVapidDetails('mailto:emmyepisode3@gmail.com',internal.vapid_public,internal.vapid_private);
  const {data:jobs,error}=await db.rpc('esc_push_claim');
  if(error) return new Response('Queue unavailable',{status:503});
  let delivered=0;
  for(const job of jobs||[]){
    const [p,d]=await Promise.all([
      db.from('esc_push_preferences').select('messages,friends,reactions,contests,invitations,weekly').eq('user_id',job.recipient).maybeSingle(),
      db.from('esc_push_devices').select('id,endpoint,p256dh,auth_secret').eq('user_id',job.recipient)
    ]);
    if(p.error||d.error) continue;
    const allowed=['messages','friends','reactions','contests','invitations','weekly'];
    const enabled=allowed.includes(job.category) && (p.data ? p.data[job.category]===true : job.category!=='weekly');
    let retry=false;
    const prior=await db.from('esc_push_deliveries').select('device_id').eq('queue_id',job.id);
    if(prior.error) continue;
    const already=new Set((prior.data||[]).map(row=>row.device_id));
    if(enabled){
      for(const device of d.data||[]){
        if(already.has(device.id)) continue;
        if(job.category==='messages' && /^esc_direct_messages:[0-9a-f-]{36}$/.test(job.event_key)){
          const messageId=job.event_key.slice('esc_direct_messages:'.length);
          const current=await db.rpc('esc_push_message_unread',{p_id:messageId,p_recipient:job.recipient});
          if(current.error){retry=true;break;}
          if(current.data!==true) break;
        }
        try{
          const target=job.category==='contests'?job.contest_destination:null;
          const payload=target?{title:String(target.title).slice(0,80),body:`Суперник: ${target.opponent}. До ${target.deadline}. Тема: ${target.topic}`,page:'contests',contest:target.id,round:target.round}:{title:'Escapism',body:job.body,page:job.page};
          await webpush.sendNotification({endpoint:device.endpoint,keys:{p256dh:device.p256dh,auth:device.auth_secret}},JSON.stringify(payload),{TTL:job.category==='messages'?60:3600});
          const recorded=await db.from('esc_push_deliveries').upsert({queue_id:job.id,device_id:device.id},{onConflict:'queue_id,device_id',ignoreDuplicates:true});
          if(recorded.error) retry=true;
        }catch(error){
          const status=Number(error?.statusCode||0);
          if(status===404||status===410){const removed=await db.from('esc_push_devices').delete().eq('id',device.id);if(removed.error)retry=true;}
          else retry=true;
        }
      }
    }
    const changed=await db.from('esc_push_queue').update(retry?{locked_until:null}:{delivered_at:new Date().toISOString(),locked_until:null}).eq('id',job.id);
    if(!changed.error&&!retry) delivered++;
  }
  return Response.json({processed:(jobs||[]).length,delivered});
});
