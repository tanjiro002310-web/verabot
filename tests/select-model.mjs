import {spawnSync} from 'node:child_process'
import {writeFileSync} from 'node:fs'
const events=[]
function status(stage){
 writeFileSync('judge-status.json',JSON.stringify({stage,events},null,2))
}
export function choose(candidates,probe){
 for(const model of new Set(candidates.filter(Boolean))){
  const result=probe(model)
  if(result.content){
   try{if(JSON.parse(result.content)?.ready===true)return model}catch{}
  }
  const error=result.error||'invalid_probe_json'
  events.push({model,error})
  if(error.startsWith('HTTP_401'))break
 }
}
if(process.argv[1]?.endsWith('/select-model.mjs')){
 status('Checking model access')
 const selected=choose([process.env.GROQ_MODEL,'openai/gpt-oss-120b',process.env.GROQ_FAST_MODEL,'openai/gpt-oss-20b'],model=>{
  const p=spawnSync(process.execPath,['tests/judge-transport.mjs'],{input:JSON.stringify({model,system:'Respond in JSON only.',prompt:'Return {"ready":true} as JSON.'}),encoding:'utf8',timeout:35000})
  return p.status===0?JSON.parse(p.stdout):{error:'transport_failed'}
 })
 if(!selected){
  status('No usable model')
  console.error('Groq check failed. See judge-status.json')
  process.exit(1)
 }
 status('Selected '+selected)
 console.log(selected)
}
