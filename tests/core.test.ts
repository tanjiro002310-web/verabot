import {engine} from '../src/core.ts'
import assert from 'node:assert/strict'
import {it as test} from 'vitest'
const now='2026-04-26T10:00:00Z'
test('version, isolation, caps, expiry and suppression',async()=>{
 const b=engine()
 const put=(scope,context_id,payload,version=1)=>b.put({scope,context_id,payload,version})[0]
 assert.equal(put('category','a',{}),200)
 assert.equal(put('category','a',{}),409)
 assert.equal(put('category','a',{pad:'a'.repeat(600000)},2),200)
 const ids=[]
 for(let i=0;i<25;i++){
  const id='m'+i
  put('merchant',id,{category_slug:'a',identity:{name:'Shop'}})
  put('trigger',id,{merchant_id:id,kind:'new_signal',payload:{title:'New enquiries'},expires_at:i===0?'2020-01-01':null})
  ids.push(id)
 }
 const run=async()=> (await b.tick({now,available_triggers:ids})).actions.length
 assert.deepEqual(await Promise.all([run(),run()]),[20,0])
 assert.equal(await run(),4)
 assert.equal(await run(),0)
 b.clear()
 assert.equal(b.health().contexts_loaded.trigger,0)
})
test('unknown chats, commitment, autoresponders, hostility',async()=>{
 const b=engine()
 const say=(message,conversation_id='c',merchant_id='m')=>b.reply({conversation_id,merchant_id,message})
 assert.equal((await say('Thank you for contacting us')).action,'wait')
 assert.equal((await say('Thank you for contacting us')).action,'end')
 const x:any=await say("ok let's do it",'b')
 assert.equal(x.action,'send')
 assert.doesNotMatch(x.body,/would you|do you|can you tell me|how about/i)
 assert.equal((await say('stop','b')).action,'end')
 assert.equal((await say('hi','z')).action,'end')
})

test('repeated business auto-replies across different threads',async()=>{
 const b=engine()
 const say=(id,mid)=>b.reply({conversation_id:id,merchant_id:mid,message:'Thank you for contacting us! Our team will respond shortly.'})
 assert.equal((await say('a','m')).action,'wait')
 assert.equal((await say('b','m')).action,'end')
 assert.equal((await say('c','other')).action,'wait')
 b.clear()
 assert.equal((await say('d','m')).action,'wait')
})
