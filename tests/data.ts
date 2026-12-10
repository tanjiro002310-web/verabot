import {engine} from '../src/core.ts'
import {readdirSync,readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const bot=engine(),ids=[]
for(const scope of ['category','merchant','customer','trigger']){
 const dir='../challenge/expanded/'+(scope==='category'?'categories':scope+'s')
 for(const f of readdirSync(dir).filter(x=>x.endsWith('.json')).sort()){
  const payload=JSON.parse(readFileSync(dir+'/'+f,'utf8'))
  const context_id=payload.slug||payload[scope+'_id']||payload.id
  assert.equal(bot.put({scope,context_id,payload,version:1})[0],200)
  if(scope==='trigger')ids.push(context_id)
 }
}
console.log(bot.health())
assert.equal(ids.length,100)
const now='2026-04-26T10:00:00Z'
for(let n=0;n<10;n++){
 const {actions}=await bot.tick({now,available_triggers:ids})
 assert.ok(actions.length<=20)
 assert.equal(new Set(actions.map(x=>x.merchant_id)).size,actions.length)
 if(!actions.length)break
 for(const a of actions)console.log(a.trigger_id,a.body)
}
