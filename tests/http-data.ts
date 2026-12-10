import {build} from '../src/server.ts'
import {readdirSync,readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
delete process.env.GROQ_API_KEY
const app=build()
const ids:string[]=[]
const now='2026-04-26T10:00:00Z'
const post=(path:string,payload:any)=>app.inject({method:'POST',url:'/v1/'+path,payload})
for(const scope of ['category','merchant','customer','trigger']){
 const dir='../challenge/expanded/'+(scope==='category'?'categories':scope+'s')
 for(const f of readdirSync(dir).filter(x=>x.endsWith('.json')).sort()){
  const payload=JSON.parse(readFileSync(dir+'/'+f,'utf8'))
  const context_id=payload.slug||payload[scope+'_id']||payload.id
  assert.equal((await post('context',{scope,context_id,version:1,payload,delivered_at:now})).statusCode,200)
  if(scope==='trigger')ids.push(context_id)
 }
}
assert.deepEqual((await app.inject('/v1/healthz')).json().contexts_loaded,{category:5,merchant:50,customer:200,trigger:100})
const seen=new Set()
for(let n=0;n<=ids.length;n++){
 const actions=(await post('tick',{now,available_triggers:ids})).json().actions
 if(!actions.length)break
 assert.ok(actions.length<=20)
 for(const a of actions){
  assert.ok(!seen.has(a.suppression_key))
  seen.add(a.suppression_key)
 }
}
assert.ok(seen.size>0)
console.log('Unique actions',seen.size)
await post('teardown',{})
await app.close()
