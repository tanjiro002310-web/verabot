import Fastify from 'fastify'
import {z} from 'zod'
import {engine} from './core.ts'
import {generate,model} from './groq.ts'
import {pathToFileURL} from 'node:url'
const context=z.object({scope:z.enum(['category','merchant','customer','trigger']),context_id:z.string().trim().min(1),version:z.number().int().nonnegative(),payload:z.record(z.unknown()),delivered_at:z.string().datetime({offset:true})})
const tickRequest=z.object({now:z.string().datetime({offset:true}),available_triggers:z.array(z.string())})
export function build(){
 const app=Fastify({trustProxy:true,bodyLimit:1048576,logger:true,disableRequestLogging:true})
 const bot=engine(generate,process.env.VERA_LOCAL_EVAL==="1"),env=process.env
 const submitted=env.SUBMITTED_AT||new Date().toISOString()
 app.setErrorHandler((err,req,res)=>{
  if(req.url==='/v1/tick')return res.code(200).send({actions:[]})
  if(req.url==='/v1/reply')return res.code(200).send({action:'wait',wait_seconds:60,rationale:'Retry later'})
  return res.code(400).send({accepted:false,reason:'invalid_body',details:'Check JSON and required fields'})
 })
 app.post('/v1/context',async(req,res)=>{
  const v=context.safeParse(req.body)
  if(!v.success)return res.code(400).send({accepted:false,reason:'invalid_context',details:v.error.issues.map(x=>x.path.join('.'))})
  const [code,out]=bot.put(v.data)
  return res.code(Number(code)).send(out)
 })
 app.post('/v1/tick',async req=>{
  const parsed=tickRequest.safeParse(req.body)
  return parsed.success ? bot.tick(parsed.data) : {actions:[]}
 })
 app.post('/v1/reply',async req=>bot.reply(req.body))
 app.get('/',async()=>({service:'VeraBot',status:'ok',health:'/v1/healthz',metadata:'/v1/metadata'}))
 app.get('/v1/healthz',async()=>bot.health())
 app.get('/v1/metadata',async()=>({team_name:env.TEAM_NAME||'Vera',team_members:(env.TEAM_MEMBERS||'').split(',').filter(Boolean),model,approach:env.APPROACH||'Consent and urgency rules with grounded Groq drafts',contact_email:env.CONTACT_EMAIL||'',version:env.VERSION||'1.0',submitted_at:submitted}))
 app.post('/v1/teardown',async()=>bot.clear())
 return app
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)await build().listen({host:process.env.VERA_LOCAL_EVAL==='1'?'127.0.0.1':'0.0.0.0',port:Number(process.env.PORT||8080)})
