export const list=(x:any)=>Array.isArray(x)?x:[]
const clean=(x:any)=>typeof x==='string'||typeof x==='number'?String(x).replaceAll('_',' '):''
const pct=(x:any)=>typeof x==='number'?Math.round(Math.abs(x)*10000)/100+'%':''
const permits={
 recall_due:['recall_reminders'],chronic_refill_due:['refill_reminders'],
 customer_lapsed_hard:['winback_offers'],customer_lapsed_soft:['winback_offers'],
 trial_followup:['kids_program_updates','trial_followup'],wedding_package_followup:['bridal_package_followup'],
 appointment_tomorrow:['appointment_reminders'],renewal_due:['renewal_reminders']
}
export function allowed(c,k){
 return c.preferences?.reminder_opt_in!==false && !c.consent?.revoked_at && !c.consent?.opted_out_at &&
 permits[k]?.some?.(s=>list(c.consent?.scope).includes(s))
}
export function planningFields(category:string){
 if(category==='gyms')return 'child’s age and preferred class time'
 if(category==='restaurants')return 'headcount, delivery date and delivery area'
 return 'preferred date and what they need'
}
export function compose(a,m,t,c,now){
 const p=t.payload||{}, k=t.kind, i=m.identity||{}, u=c?.identity||{}
 const ref=p.top_item_id||p.digest_item_id||p.alert_id
 const d=list(a.digest).find(x=>ref&&x?.id===ref)
 if(p.placeholder||ref&&!d||c&&!allowed(c,k)||!c&&t.scope==='customer')return
 const name=clean(c?u.name:i.owner_first_name||i.name)
 const offer=clean(list(m.offers).find(x=>x?.status==='active')?.title)
 const slots=list(p.available_slots||p.next_session_options).filter(x=>Date.parse(x?.iso)>=now&&x.label).slice(0,2).map(x=>x.label)
 const ask=slots.length===1?'Does '+slots[0]+' work for you?':slots.length?'Which works for you — '+slots.join(' or ')+'?':'Shall we check available times?'
 const metric=clean(p.metric), change=pct(p.delta_pct)
 const locality=clean(i.locality)
 const area=locality?' in '+locality:''
 const perf=m.performance||{}
 const recent=Number.isFinite(perf.views)&&Number.isFinite(perf.calls)&&perf.window_days
   ? ' Your listing'+area+' had '+perf.views+' views and '+perf.calls+' calls in the past '+perf.window_days+' days':''
 const matchTime=clean(p.match_time_iso).match(/T(\d\d:\d\d)/)?.[1]
 const visits=c?.relationship?.visits_total
 const returnOffer=list(m.offers).find(x=>x?.status==='active'&&['winback','returning_customer'].includes(x.audience))
 const preferred=clean(c?.preferences?.preferred_slots)
 const topic=clean(p.intent_topic)
 const shop=clean(i.name)
 const isGym=m.category_slug==='gyms'
 const catering=m.category_slug==='restaurants'
 const planningCopy=topic&&('here’s a post for '+shop+area+': “Enquiries are welcome for '+topic+'. Message us with '+planningFields(m.category_slug)+'”')
 const retailReference=catering&&/thali/i.test(topic)&&/thali/i.test(offer)
  ? '. Use '+offer+' as your retail reference when quoting bulk orders' : ''
 const gymPlanning=topic&&'for '+shop+'’s '+topic+area+', ask parents for their child’s age and preferred class time so you can group families before setting the schedule'
 const facts={
 research_digest:[d?.title&&[d.source,d.title].filter(Boolean).join(' — '),'Want the study summary?'],
 regulation_change:[d?.title&&[d.title,!d.title.includes(p.deadline_iso)&&p.deadline_iso].filter(Boolean).join(' · deadline '),'Shall I draft a compliance checklist?'],
 cde_opportunity:[d?.title&&[d.title,p.credits&&p.credits+' credits',clean(p.fee)].filter(Boolean).join(' · '),'Want the session details?'],
 supply_alert:[p.molecule&&list(p.affected_batches).length&&(p.manufacturer?p.manufacturer+' ':'')+p.molecule+' batch alert — '+p.affected_batches.join(', '),'Before dispensing, can you check whether any code matches your stock?'],
 recall_due:[p.service_due&&'Your '+clean(p.service_due)+' is due'+(p.due_date?' on '+p.due_date:''),ask],
 chronic_refill_due:[p.stock_runs_out_iso&&'Your regular refill is expected around '+p.stock_runs_out_iso.slice(0,10),'Shall we check stock for pickup?'],
 wedding_package_followup:[p.wedding_date&&'With your wedding on '+p.wedding_date+(p.trial_completed?' and your trial complete':'')+', we can plan skin prep around your schedule',slots.length?ask:'Would you like us to check consultation times for this week?'], 
 trial_followup:[p.trial_date&&'Following your trial on '+p.trial_date+', we can plan the next session',ask],
 customer_lapsed_hard:[p.days_since_last_visit&&'It’s been '+p.days_since_last_visit+' days since your last visit. '+(visits>1?'You’ve already made it here '+visits+' times. ':'')+(returnOffer?'We have '+clean(returnOffer.title):'Let’s start small, at your pace'),returnOffer?'Want the details?':m.category_slug==='gyms'?'Want us to check times for an easy '+(preferred?preferred+' ':'')+'restart session?':'Shall we check a time for your next visit?'], 
 perf_dip:[metric&&change&&metric+' fell '+change+(p.window?' over '+clean(p.window):'')+(typeof p.vs_baseline==='number'?' against a baseline of '+p.vs_baseline:'')+(offer?' — try leading with '+offer:''),'Shall I draft a listing update?'],
 perf_spike:[metric&&change&&metric+(locality?' in '+locality:'')+' rose '+change+(p.window?' over '+clean(p.window):'')+(typeof p.vs_baseline==='number'?' against a baseline of '+p.vs_baseline:'')+(p.likely_driver?' — '+clean(p.likely_driver)+' may have helped':''),'Shall I draft a follow-up post while interest is up?'],
 seasonal_perf_dip:[metric&&change&&metric+' fell '+change+(p.is_expected_seasonal?' in an expected seasonal slowdown. I’d hold off on discounting':''),'Shall I draft a return-to-training post?'],
 renewal_due:[p.days_remaining!=null&&[p.plan,'renewal in '+p.days_remaining+' days',p.renewal_amount&&'₹'+p.renewal_amount].filter(Boolean).join(' · '),'Shall I summarise your listing results before you renew?'],
 festival_upcoming:[p.festival&&p.days_until<=30&&p.festival+' is approaching'+(offer?' — feature '+offer:''),'Shall I draft a festive post?'],
 ipl_match_today:[p.match&&p.match_time_iso?.slice(0,10)===t.today&&p.match+(p.venue?' at '+p.venue:'')+(matchTime?' starts at '+matchTime:' is today')+'. '+(offer?'Your listed offer is '+offer+'. ':'')+'I’d lead with pre-orders'+area+' rather than another discount','Shall I draft a menu post for before the match?'], 
 winback_eligible:[p.lapsed_customers_added_since_expiry&&p.lapsed_customers_added_since_expiry+' more customers have lapsed '+(p.days_since_expiry?'in the '+p.days_since_expiry+' days since your plan expired':'since your plan expired')+'. A personal check-in could bring regulars back without a discount','Shall I draft a '+(m.category_slug==='salons'?'rebooking':'return')+' note for opted-in customers'+area+'?'], 
 dormant_with_vera:[p.last_topic&&'we last spoke about '+clean(p.last_topic)+(p.days_since_last_merchant_message?' '+p.days_since_last_merchant_message+' days ago':'')+(recent?'.'+recent:''),recent?'Before you decide, shall I show you a change that could turn more views into calls?':'Would a short recap of your options save you time?'], 
 curious_ask_due:[p.ask_template&&[i.locality,'This week’s '+(m.category_slug==='salons'?'salon':'service')+' enquiries'].filter(Boolean).join(' · '),'Which service are people asking for most?'],
 review_theme_emerged:[p.theme&&clean(p.theme)+' came up'+(p.occurrences_30d?' '+p.occurrences_30d+' times this month':' in reviews')+'. Suggested reply: “Thanks for flagging the delay. Please message your order details so we can look into it privately”','Shall I tailor that reply to the review before you post it?'],
 competitor_opened:[p.competitor_name&&p.competitor_name+' opened '+(p.distance_km!=null?p.distance_km+' km away':'nearby')+(offer?' — keep your own '+offer+' visible instead of matching prices':''),'Want a side-by-side offer comparison?'],
 milestone_reached:[metric&&p.value_now!=null&&metric+' is at '+p.value_now+(p.milestone_value?' · target '+p.milestone_value:''),'Want a neutral feedback request?'],
 gbp_unverified:[p.verified===false&&clean(i.name||'Your listing')+' is still unverified. Open your Google profile and select Get verified to see the options available for this listing'+(p.verification_path?' ('+clean(p.verification_path)+')':''),'Shall I walk you through the option your profile shows?'],
 active_planning_intent:[topic&&(isGym?gymPlanning:planningCopy+retailReference), catering?'Should we offer a pickup version or keep this delivery-focused?':'Want a copy-ready enquiry post?'],
 category_seasonal:[p.season&&list(p.trends).length&&clean(p.season)+' · '+clean(p.trends[0]),'Worth checking shelf stock today?']
 }
 const [signal,cta]=facts[k]||[clean(p.title||p.summary||p.metric_or_topic),'Want a short action plan?']
 if(!signal||!name||!k)return
 const hi=/^hi|hindi/i.test(c?u.language_pref:list(i.languages)[0])
 const prefix=(hi?'Namaste ':'')+(!c&&m.category_slug==='dentists'&&i.owner_first_name?'Dr. ':'')+name+(c&&i.name?' — '+i.name:'')
 const question=hi&&slots.length?'Kaunsa time suit karega — '+slots.join(' ya ')+'?':hi&&k==='chronic_refill_due'?'Pickup ke liye stock check karein?':hi?'Agla step share karein?':cta
 const body=prefix+(c?'. ':', ')+signal+'. '+question
 return {body,preserveDraft:!hi&&(k==='review_theme_emerged'||k==='active_planning_intent'&&!isGym),cta:(/^(Which|What|Kaunsa)/.test(question)||question.includes(' or '))?'open_ended':'binary_yes_no',rationale:'The '+clean(k)+' signal supports this specific next step.',name,signal,question,hi,
 data:{kind:k,language:hi?'Hinglish':'English',voice:{tone:a.voice?.tone,register:a.voice?.register,vocab_taboo:a.voice?.vocab_taboo},
 identity:c?{name:i.name}:{name:i.name,locality,owner_first_name:i.owner_first_name,languages:i.languages},
 offer:c?returnOffer?.title:offer,customer:c&&{name,language:u.language_pref,slots,scope:c.consent?.scope},
 history:c?[]:list(m.conversation_history).slice(-3).map(x=>String(x?.body||'').slice(0,140))}}
}
