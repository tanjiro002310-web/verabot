import {it,expect} from 'vitest'
import {engine} from '../src/core.ts'
const now='2026-04-26T10:00:00Z'
async function example(kind,payload,customer:any=null,proposal='',merchant={}){
 const bot=engine(async(_data,check,_deadline,_reply,record)=>{
  if(!proposal)return
  const reason=check(proposal)
  if(reason){record(reason);return}
  return {body:proposal,cta:'binary_yes_no',rationale:'Test message'}
 },true)
 const entries={
  category:{},
  merchant:{category_slug:'x',identity:{name:'Orchid',owner_first_name:'Sam',locality:'West'},...merchant},
  customer:customer&&{...customer,merchant_id:'x'},trigger:{kind,payload,merchant_id:'x',customer_id:customer?'x':null}
 }
 for(const [scope,value] of Object.entries(entries)){
  if(value)bot.put({scope,context_id:scope==='category'?entries.merchant.category_slug:'x',version:1,payload:value})
 }
 const action=(await bot.tick({now,available_triggers:['x']})).actions[0]
 expect(action).toBeDefined()
 const yes=async()=>bot.reply({...action,message:'yes'})
 return {action,yes}
}
it('does not treat a time preference as an available appointment',async()=>{
 const {action}=await example('wedding_package_followup',{wedding_date:'2026-10-20'},
  {identity:{name:'Kim'},preferences:{preferred_slots:'Saturday'},consent:{scope:['bridal_package_followup']}},
  'Kim, Orchid has a slot still open on Saturday. Book it?')
 expect(action._evaluation.composer).toBe('deterministic')
 expect(action.body).toContain('Orchid')
 expect(action.body).not.toContain('Saturday')
})
it('does not reuse unrelated counts as order volume',async()=>{
 const {action}=await example('new_signal',{title:'Lunch box enquiries'},null,
  'Sam, you have 18 daily orders. Want a plan?',{performance:{calls:18}})
 expect(action.body).not.toContain('18')
 expect(action._evaluation.failures).toContain('Use only supplied numbers')
})
it('uses real visit counts without promising an unverified free trial',async()=>{
 const {action,yes}=await example('customer_lapsed_hard',{days_since_last_visit:42},
  {identity:{name:'Alex'},relationship:{visits_total:12},consent:{scope:['winback_offers']}},'',
  {category_slug:'gyms',offers:[{status:'active',title:'3 free trial classes'}]})
 expect(action.body).toContain('12 times')
 expect(action.body).not.toContain('free')
 expect((await yes()).body).toContain('easy session')
})
it('delivers the listing suggestion promised to a dormant merchant',async()=>{
 const {action,yes}=await example('dormant_with_vera',{last_topic:'renewal',days_since_last_merchant_message:35},null,'',{performance:{views:520,calls:7,window_days:28}})
 expect(action.body).toContain('520 views and 7 calls')
 expect((await yes()).body).toContain('first line')
})
it('responds to a match-day opt-in without extending a weekday offer',async()=>{
 const {action,yes}=await example('ipl_match_today',{match:'A vs B',match_time_iso:'2026-04-26T18:30:00+05:30'},null,'',{offers:[{status:'active',title:'Half price (Monday only)'}]})
 expect(action.body).toContain('18:30')
 const response=await yes()
 expect(response.body).toContain('A vs B')
 expect(response.body).not.toContain('Half price')
})
it('creates a rebooking note after the merchant agrees',async()=>{
 const {action,yes}=await example('winback_eligible',{days_since_expiry:30,lapsed_customers_added_since_expiry:12})
 expect(action.body).toContain('30 days')
 expect((await yes()).body).toContain('welcome you back')
})
