import {it,expect} from 'vitest'
import {engine} from '../src/core.ts'
const now='2026-05-01T10:00:00Z'
async function setup(kind='renewal_due',payload:any={renewal_amount:3400,days_remaining:9},customer=false,generate?:any){
 const b=engine(generate)
 const put=(scope,id,payload,version=1)=>b.put({scope,context_id:id,payload,version})
 const merchant={category_slug:'studio',identity:{name:'Fit Studio',owner_first_name:'Sam'},performance:{views:605,calls:14,window_days:30}}
 const trigger={merchant_id:'a',kind,payload,customer_id:customer?'c':null,suppression_key:'shared'}
 put('category','studio',{})
 put('merchant','a',merchant)
 put('trigger','t',trigger)
 if(customer)put('customer','c',{merchant_id:'a',identity:{name:'Mo (parent: Jo)',language_pref:kind==='chronic_refill_due'?'hi':'en'},consent:{scope:[kind==='chronic_refill_due'?'refill_reminders':'trial_followup']}})
 const tick=async(id='t')=>(await b.tick({now,available_triggers:[id]})).actions[0]
 const action=await tick()
 const say=async(message:string,received_at=now)=>b.reply({...action,message,received_at})
 return {put,merchant,trigger,action,say,tick}
}
it('uses latest performance on renewal and explains the decision',async()=>{
 const {action,say,put,merchant}=await setup()
 expect(action.body).toContain('605 views')
 put('merchant','a',{...merchant,performance:{views:885,calls:21}},2)
 expect((await say('yes')).body).toContain('885 views and 21 calls')
})
it('ends on a clear decline',async()=>expect((await (await setup()).say('No thanks')).action).toBe('end'))
it('pauses when asked',async()=>expect((await (await setup()).say('remind me tomorrow')).action).toBe('wait'))
it('isolates shared event keys between merchants',async()=>{
 const {put,merchant,trigger,tick}=await setup()
 put('merchant','b',merchant)
 put('trigger','u',{...trigger,merchant_id:'b'})
 expect((await tick('u'))?.merchant_id).toBe('b')
})
const trial=()=>setup('trial_followup',{trial_date:'2026-04-24',next_session_options:[
 {label:'Thursday',iso:'2026-04-30T12:00:00Z'},{label:'Saturday',iso:'2026-05-02T12:00:00Z'}]},true)
it('addresses the parent',async()=>expect((await trial()).action.body).toMatch(/^Jo .*Mo/))
it('numbers only displayed choices',async()=>expect((await (await trial()).say('1')).body).toContain('Saturday'))
it('rechecks availability after time passes',async()=>expect((await (await trial()).say('Saturday','2026-05-04T00:00:00Z')).body).toContain('rechecked'))
it('allows complete answers with no forced question',async()=>{
 const {say}=await setup('renewal_due',{days_remaining:9,renewal_amount:3400},false,async(_,valid,_deadline,reply)=>reply&&!valid('The fee is ₹3400.')?{body:'The fee is ₹3400.'}:undefined)
 expect(await say('Can you clarify the figure?')).toMatchObject({action:'send',body:'The fee is ₹3400.',cta:'none'})
})
it('avoids assuming every review concerns delivery',async()=>{
 const {action}=await setup('review_theme_emerged',{theme:'staff_courtesy',occurrences_30d:3})
 expect(action.body).not.toContain('delay')
})
it('keeps review requests neutral and specific',async()=>{
 const {action,say}=await setup('milestone_reached',{metric:'review_count',value_now:80,milestone_value:90})
 expect(action.body).toContain('10 short')
 expect((await say('yes')).body).toContain('honest review')
})

it.each(['No, thank you','Please do not message me again','Don’t message me','No thanks!'])('ends before generation for %s',async msg=>{
 const {say}=await setup(undefined,undefined,false,async(_,__,___,reply)=>{if(reply)throw Error('unexpected generation')})
 expect((await say(msg)).action).toBe('end')
})
it('honours a request to try later',async()=>expect((await (await setup()).say('I am busy, try later')).action).toBe('wait'))
it.each([['How much is renewal?','₹3400'],['Yes but what is the price?','₹3400'],['What were my calls?','14 calls'],['How many views?','605 views']])('uses current figures for %s',async(msg,expected)=>{
 expect((await (await setup()).say(msg)).body).toContain(expected)
})
it.each(['Can you draft it?','Ok lets do it. Whats next?'])('delivers a draft for %s',async msg=>{
 const {say}=await setup('active_planning_intent',{intent_topic:'evening_classes'})
 expect((await say(msg)).body).toContain('evening classes')
})
const slots=[{iso:'2026-05-06T18:00:00+05:30',label:'Wed 6pm'},{iso:'2026-05-07T17:00:00+05:30',label:'Thu 5pm'}]
it.each(['5pm','Thursday please','5 pm','3'])('handles slot input %s',async msg=>{
 const {say}=await setup('trial_followup',{trial_date:'2026-04-24',next_session_options:slots},true)
 const result=await say(msg)
 expect(result.body).toContain('Thu 5pm')
 if(msg==='3')expect(result.body).toContain('Wed 6pm')
 else expect(result.body).not.toContain('Wed 6pm')
})
it('does not close a Hinglish conversation when a slot disappears',async()=>{
 const {say,put,trigger}=await setup('trial_followup',{trial_date:'2026-04-24',next_session_options:slots},true)
 put('customer','c',{merchant_id:'a',identity:{language_pref:'hi'},consent:{scope:['trial_followup']}},2)
 put('trigger','t',{...trigger,payload:{next_session_options:[]}},2)
 expect(await say('1')).toMatchObject({action:'send',body:expect.stringContaining('confirm nahi')})
})
it('answers an opted-in refill request in Hinglish',async()=>{
 const {say}=await setup('chronic_refill_due',{stock_runs_out_iso:'2026-05-05'},true)
 expect(await say('yes')).toMatchObject({action:'send',body:expect.stringContaining('stock')})
})
