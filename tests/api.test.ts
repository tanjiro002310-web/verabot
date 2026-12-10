import {it,expect,vi,afterEach} from 'vitest'
import {build} from '../src/server.ts'
import {engine} from '../src/core.ts'
import {generate} from '../src/groq.ts'
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs()})
const now='2026-04-26T10:00:00Z'
it('validates HTTP, versions, body limit, counts and teardown',async()=>{
 const app=build()
 const post=(payload:any,url='/v1/context')=>app.inject({method:'POST',url,payload})
 const ctx={scope:'category',context_id:'a',payload:{text:'a'.repeat(600000)},version:1,delivered_at:now}
 for(const x of [{},{...ctx,scope:'bad'},{...ctx,payload:null}])expect((await post(x)).statusCode).toBe(400)
 for(const [version,status] of [[1,200],[1,409],[2,200],[1,409]])expect((await post({...ctx,version})).statusCode).toBe(status)
 expect((await app.inject('/v1/healthz')).json().contexts_loaded.category).toBe(1)
 expect((await post({},'/v1/tick')).json()).toEqual({actions:[]})
 await post({},'/v1/teardown')
 expect((await app.inject('/v1/healthz')).json().contexts_loaded.category).toBe(0)
 await app.close()
})
it('falls back deterministically on Groq timeout or 503',async()=>{
 vi.stubEnv('GROQ_API_KEY','mock')
 const mock=vi.fn().mockRejectedValueOnce(new DOMException('timeout','AbortError')).mockResolvedValue({ok:false,status:503})
 vi.stubGlobal('fetch',mock)
 async function run(){
  const b=engine(generate)
  for(const [scope,payload] of Object.entries({category:{},merchant:{category_slug:'x',identity:{name:'Shop'}},trigger:{kind:'new',merchant_id:'x',payload:{title:'New demand'}}}))b.put({scope,context_id:'x',version:1,payload})
  return (await b.tick({now,available_triggers:['x']})).actions
 }
 const a=await run()
 expect(a).toHaveLength(1)
 expect(await run()).toEqual(a)
 expect(mock).toHaveBeenCalledTimes(4)
})
it('reports composition provenance only in local evaluation mode',async()=>{
 vi.stubEnv('GROQ_API_KEY','test')
 const body='Shop, new demand today. Want a draft?'
 const response={choices:[{message:{content:JSON.stringify({body,cta:'binary_yes_no',rationale:'New demand'})}}]}
 for(const [enabled,success] of [[false,true],[true,true],[true,false]]){
  vi.stubEnv('VERA_LOCAL_EVAL',enabled?'1':'0')
  vi.stubGlobal('fetch',vi.fn(async()=>success?Response.json(response):new Response('',{status:403})))
  const app=build()
  for(const [scope,payload] of Object.entries({category:{},merchant:{category_slug:'x',identity:{name:'Shop'}},trigger:{kind:'new',merchant_id:'x',payload:{title:'New demand'}}})){
   await app.inject({method:'POST',url:'/v1/context',payload:{scope,context_id:'x',version:1,payload,delivered_at:now}})
  }
  const result=await app.inject({method:'POST',url:'/v1/tick',payload:{now,available_triggers:['x']}})
  const action=result.json().actions[0]
  if(!enabled)expect(action).not.toHaveProperty('_evaluation')
  else expect(action._evaluation).toEqual(success?{composer:'groq',failures:[]}:{composer:'deterministic',failures:['http_403']})
  await app.close()
 }
})
