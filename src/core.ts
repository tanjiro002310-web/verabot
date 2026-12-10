import {createHash} from 'node:crypto'
import {compose,list,allowed,planningFields} from './compose.ts'
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex')
const iso=()=>new Date().toISOString()
const norm=x=>String(x).trim().toLowerCase().replace(/\s+/g,' ')
const numbers=x=>x.replace(/(\d)\s+%/g,'$1%').replace(/₹\s+/g,'₹').match(/₹?\d+(?:,\d{3})*(?:\.\d+)?%?/g)||[]
function check(data,old,hi){
 const src=JSON.stringify(data)
 const nums=new Set(numbers(src))
 return (body,action=false)=>{
  if(!body?.trim()||old.some(x=>norm(x)===norm(body)))return 'Avoid repetition'
  if((!action&&!/^[^?]+\?$/.test(body))||/https?:/i.test(body))return 'End with exactly one question and no links'
  if(list(data.voice?.vocab_taboo).some(w=>norm(body).includes(norm(w)))||/\b(cure|guaranteed|miracle)\b/i.test(body))return 'Remove taboo terms'
  if(numbers(body).some(n=>!nums.has(n)))return 'Use only supplied numbers'
  if(hi&&!/[ऀ-ॿ]|\b(namaste|hai|kya|aap|karein|liye|ka|ki|hain|bheju)\b/i.test(body))return 'Use Hinglish'
  if(!hi&&/[ऀ-ॿ]/.test(body))return 'Use English'
  return ''
 }
}
export function engine(generate:any=async()=>undefined,diagnostics=false){
 const db={category:new Map(),merchant:new Map(),customer:new Map(),trigger:new Map()}
 const nudges=new Map(), lastAuto=new Map()
 const sent=new Set(),blocked=new Set(),chats=new Map(),cache=new Map()
 let epoch=0
 function put({scope,context_id:id,version:v,payload:p}){
  const old=db[scope].get(id)
  if(old&&old.v>=v)return [409,{accepted:false,reason:'stale_version',current_version:old.v}]
  db[scope].set(id,{v,p})
  return [200,{accepted:true,ack_id:'ack_'+id+'_v'+v,stored_at:iso()}]
 }
 const get=(s,id)=>db[s].get(id)?.p
 function candidate(id,now){
  const t=get('trigger',id),mid=t?.merchant_id,cid=t?.customer_id||null
  const m=get('merchant',mid),a=get('category',m?.category_slug),c=get('customer',cid)
  const key=t?.suppression_key||id
  if((nudges.get(mid+'|'+cid)||0)>=3)return
  if(!t||!m||!a||!mid||cid&&(!c||c.merchant_id&&c.merchant_id!==mid)||m.opted_out||m.conversation_ended||blocked.has(mid)||blocked.has(mid+'|'+cid)||sent.has(key)||Date.parse(t.expires_at)<now||t.urgency===0)return
  const base=compose(a,m,{...t,today:new Date(now+19800000).toISOString().slice(0,10)},c,now)
  if(!base)return
  const old=cid?[]:list(m.conversation_history).map(x=>x?.body)
  for(const s of chats.values())if(s.mid===mid&&s.cid===cid)old.push(...s.bodies)
  const checkText=check({voice:base.data.voice,verified:base.body},old,base.hi)
  const valid=(body:string)=>{
   const violation=checkText(body)
   if(violation||body===base.body)return violation
   if(!norm(body).includes(norm(base.name)))return 'Keep the recipient name'
   if(cid&&m.identity?.name&&!norm(body).includes(norm(m.identity.name)))return 'Include the shop name'
   if(cid&&!base.data.customer?.slots.length&&/\b(slot|slots|booking|booked|reserved|available at|lock in|still open)\b/i.test(body))return 'Do not claim availability'
   if(/\b(most (studios|clinics|shops|salons)|everyone|guarantee|your current setup|your current equipment|orders a day|per day|industry average)\b/i.test(body))return 'Avoid unsupported claims'
   if(body.length>340)return 'Keep the message short'
   return ''
  }
  if(valid(base.body))return
  const h=hash(['v2',id,db.trigger.get(id).v,db.category.get(m.category_slug).v,db.merchant.get(mid).v,db.customer.get(cid)?.v,base.body])
  return {id,mid,cid,key,base,valid,h,t}
 }
 async function tick({now,available_triggers:ids}){
  const start=epoch,time=Date.parse(now),deadline=Date.now()+12500
  if(!Number.isFinite(time)||!Array.isArray(ids))return {actions:[]}
  const chosen=new Map(),keys=new Set()
  for(const id of [...ids].sort((a,b)=>get('trigger',b)?.urgency-get('trigger',a)?.urgency)){
   try{
    const v=candidate(id,time)
    if(!v||chosen.has(v.mid)||keys.has(v.key))continue
    chosen.set(v.mid,v);keys.add(v.key)
    if(chosen.size===20)break
   }catch{}
  }
  const actions=await Promise.all([...chosen.values()].map(async v=>{
   const {id,mid,cid,key,base:b,valid,h,t}=v
   if(!cache.has(h)){
    const failures:string[]=[]
    const request=Promise.resolve(b.preserveDraft?undefined:generate({...b.data,draft:b.body},valid,deadline,false,
      (reason:string)=>{failures.push(reason)}))
    cache.set(h,request.then(result=>({result,failures})))
   }
   const {result,failures}=await cache.get(h)
   const x=result || b
   const trace=diagnostics?{_evaluation:{composer:result?'groq':'deterministic',failures}}:{}
   if(epoch!==start||valid(x.body)||candidate(id,time)?.h!==h)return
   const conv='conv_'+mid+'_'+id+'_'+h.slice(0,8)
   if(chats.has(conv))return
   sent.add(key)
   const recipient=mid+'|'+cid
   nudges.set(recipient,(nudges.get(recipient)||0)+1)
   chats.set(conv,{mid,cid,id,bodies:[x.body],turns:[],auto:0})
   return {...trace,conversation_id:conv,merchant_id:mid,customer_id:cid,trigger_id:id,send_as:cid?'merchant_on_behalf':'vera',template_name:'vera_'+t.kind+'_v1',template_params:[b.name,b.signal,x.body.split(/[.!]\s+/).pop()],body:x.body,cta:x.cta,suppression_key:key,rationale:x.rationale}
  }))
  return {actions:actions.filter(Boolean)}
 }
 async function reply(r){
  const {conversation_id:id,merchant_id:mid,customer_id:cid=null,message}=r
  const start=epoch
  const s=chats.get(id)||{mid,cid,turns:[],bodies:[],auto:0}
  const end=(rationale)=>({action:'end',rationale})
  if(typeof message!=='string'||!message.trim()||!id||!mid||s.mid!==mid||s.cid!==cid||s.closed||blocked.has(mid)||blocked.has(mid+'|'+cid))return end('Thread unavailable')
  chats.set(id,s)
  const msg=norm(message),repeat=s.turns.includes(msg)
  s.turns.push(msg)
  if(/\b(stop|unsubscribe|spam|not interested|fuck|idiot|shut up|abuse|chutiya|band karo|mat bhejo)\b|बंद करो/i.test(msg)){
   blocked.add(cid?mid+'|'+cid:mid);s.closed=true;return end('Respect opt-out')
  }
  const recipient=mid+"|"+cid
  if(repeat||/thank(s| you) for (contacting|reaching|messaging)|team will|automated|auto.reply|shukriya.*team|धन्यवाद.*टीम|we will get back/.test(msg)){
   const previous=lastAuto.get(recipient)
   lastAuto.set(recipient,{msg,time:Date.now()})
   if(repeat||++s.auto>1||previous?.msg===msg&&Date.now()-previous.time<14400000){s.closed=true;return end('Repeated automated response')}
   return {action:'wait',wait_seconds:14400,rationale:'Allow a human to respond'}
  }
  lastAuto.delete(recipient)
  nudges.delete(recipient)
  const m=get('merchant',mid)||{},a=get('category',m.category_slug)||{},t=get('trigger',s.id)||{},c=get('customer',cid)
  if(cid&&(!c||c.merchant_id!==mid||!allowed(c,t.kind)))return end('No matching consent')
  const p=t.payload||{},d=list(a.digest).find(x=>x?.id&&[p.top_item_id,p.digest_item_id,p.alert_id].includes(x.id))
  const offer=list(m.offers).find(x=>x?.status==='active')?.title
  const hi=/[ऀ-ॿ]|\b(hai|kya|haan|mujhe|bhejo|karo|kaise)\b/.test(msg)||(!/[a-z]{4}/.test(msg)&&/^hi/.test(c?.identity?.language_pref||m.identity?.languages?.[0]))
  const data={voice:a.voice,offer:cid?undefined:offer,digest:d,payload:p,history:s.bodies.slice(-3),previous:s.turns.slice(-4,-1),message,language:hi?'Hinglish':'English'}
  const valid=check(data,s.bodies,hi)
  let body,reason
  s.intent='redirect'
  if((t.kind==='active_planning_intent'&&/^(pickup|delivery|weekdays?|weekends?)[.!]?$/i.test(msg))||/^(yes|ok(?:ay)?\b|go ahead|send it|sure|haan|हाँ|करो|[12]$)|let.?s do it|mujhe jud|what.?s next|bhejo/.test(msg)){
   s.intent='action'
   const followups={
    active_planning_intent:p.intent_topic?'Enquiries are welcome for '+String(p.intent_topic).replaceAll('_',' ')+' at '+(m.identity?.name||'our business')+'. Message us with '+(msg.startsWith('pickup')?'headcount and preferred pickup date':planningFields(m.category_slug))+'.':undefined,
    dormant_with_vera:'Move the booking prompt to the first line of your listing. Try “Call us to check today’s appointment times.”',
    winback_eligible:'We’d love to welcome you back to '+(m.identity?.name||'our shop')+'. Reply with a day that suits you and we’ll check available times.',
    ipl_match_today:'Watching '+p.match+' today? Message us before the match with your order and preferred pickup time. We’ll confirm availability.',
    perf_spike:p.likely_driver?'Interested in '+String(p.likely_driver).replaceAll('_',' ').replace(/ post$/i,'')+'? Message us for details and timings.':undefined
   }
   const draft=followups[t.kind]||(t.kind==='gbp_unverified'?'Open your Google Business Profile and select verification. Follow the method shown there.':t.kind==='review_theme_emerged'?'Thanks for telling us about '+String(p.theme).replaceAll('_',' ')+'. Please share your order details privately so we can look into it.':d?.summary||d?.title||(p.intent_topic?'Interested in '+String(p.intent_topic).replaceAll('_',' ')+'? Share your preferred date.':offer?'Now available: '+offer+'. Message us for details.':'Planning a visit? Message us with your preferred time.'))
   const slot=list(p.available_slots||p.next_session_options)[Number(msg)-1]
   body=cid&&slot?.label?'Preferred time: '+slot.label+'. Please wait for confirmation.':cid?(hi?'Apna preferred time bhejein. Booking confirm nahi hui hai.':'Please share your preferred time for confirmation. No booking has been made.'):(hi?'Draft tayyar hai — ':'Draft — ')+draft+' '+(hi?'Review karke bhejein.':d?'Review the source before applying it.':'Review before sharing.')
   if(t.kind==='dormant_with_vera'&&!cid)body=(hi?'Yeh try karein — ':'')+draft
   if(cid&&t.kind==='customer_lapsed_hard'&&m.category_slug==='gyms'){
    body=hi?'Halka start karein. Apna preferred time bhejein, hum availability check karenge.':'Let’s start with an easy session. Send your preferred day and we’ll check availability.'
   }
   reason='Provide the requested next step without claiming execution'
  }else if(/gst|tax filing|weather|politics|cricket score/.test(msg)){
   body=hi?'Ismein madad nahi kar sakti. Listing par wapas chalein?':'I can’t help with that here. Shall we return to '+(cid?'your reminder':'your listing')+'?'
   reason='Redirect unrelated request'
  }else{
   s.intent='question'
   const x=await generate(data,valid,Date.now()+10500,true)
   body=x?.body||((d?.summary||(!cid&&offer)||'I don’t have that detail yet')+'. '+(hi?'Kya aap thoda aur bata sakte hain?':'Which detail matters most to you?'))
   reason=x?.rationale||'Clarify without guessing'
  }
  if(epoch!==start||s.closed||blocked.has(mid)||blocked.has(mid+'|'+cid)||valid(body,s.intent==='action'))return end('Avoid unsafe or repeated content')
  s.bodies.push(body)
  return {action:'send',body,cta:s.intent==='action'?'none':'open_ended',rationale:reason}
 }
 return {put,tick,reply,health:()=>({status:'ok',uptime_seconds:Math.floor(process.uptime()),contexts_loaded:Object.fromEntries(Object.entries(db).map(([k,v])=>[k,v.size]))}),clear(){epoch++;[...Object.values(db),sent,blocked,chats,cache,nudges,lastAuto].forEach(x=>x.clear());return {ok:true}}}
}
