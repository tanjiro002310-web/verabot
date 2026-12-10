// Alternate HTTPS client for the supplied judge. Never print credentials or prompts.
import {readFileSync} from 'node:fs'
const input=JSON.parse(readFileSync(0,'utf8'))
let result
try{
 const res=await fetch('https://api.groq.com/openai/v1/chat/completions',{
  method:'POST',signal:AbortSignal.timeout(30000),
  headers:{Authorization:'Bearer '+process.env.GROQ_API_KEY,'Content-Type':'application/json'},
  body:JSON.stringify({model:input.model,messages:[{role:'system',content:input.system},{role:'user',content:input.prompt}],temperature:0.2,max_completion_tokens:2400,...(input.model.startsWith('openai/gpt-oss-')?{reasoning_effort:'low'}:{}),response_format:{type:'json_object'}})
 })
 const data=await res.json().catch(()=>({}))
 const code=String(data.error?.code||'')
 result=res.ok?{content:data.choices?.[0]?.message?.content}:{error:'HTTP_'+res.status+(/^[a-z_]{1,40}$/.test(code)?'_'+code:''),retry:Number(res.headers.get('retry-after'))||0}
}catch(e){result={error:String(e.cause?.code||e.name).replace(/[^A-Z_]/g,'').slice(0,40)||'network_error'}}
console.log(JSON.stringify(result))
