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
 if(customer)put('customer','c',{merchant_id:'a',identity:{name:'Mo (parent: Jo)'},consent:{scope:['trial_followup']}})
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
 expect(await say('What is the price?')).toMatchObject({action:'send',body:'The fee is ₹3400.',cta:'none'})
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
