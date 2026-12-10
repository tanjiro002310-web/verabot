import {it,expect} from 'vitest'
import {choose} from './select-model.mjs'
it('selects a working model after a model access failure',()=>{
 const picked=choose(['old','new'],m=>m==='old'?{error:'HTTP_404_model_not_found'}:{content:'{"ready":true}'})
 expect(picked).toBe('new')
})
it('stops on invalid credentials',()=>{
 let attempts=0
 expect(choose(['a','b'],()=>{attempts++;return {error:'HTTP_401'}})).toBeUndefined()
 expect(attempts).toBe(1)
})
