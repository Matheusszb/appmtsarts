import {it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
it('Web Push mantém o deep link, deduplica pela tag e bloqueia URLs externas',async()=>{
 const events:Record<string,(event:unknown)=>void>={},shown:{title:string;options:{data:{url:string};tag:string}}[]=[];let navigated='';
 const self={location:{origin:'https://control.example.com'},addEventListener:(name:string,fn:(e:unknown)=>void)=>{events[name]=fn},registration:{showNotification:async(title:string,options:{data:{url:string};tag:string})=>{shown.push({title,options})}},clients:{matchAll:async()=>[{url:'https://control.example.com/',navigate:async(url:string)=>{navigated=url},focus:()=>{}}]}};
 runInNewContext(readFileSync('public/sw.js','utf8'),{self,URL,Response,fetch});const waits:Promise<unknown>[]=[];
 const url='/cobrancas-mensais?cobranca=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';events.push({data:{json:()=>({title:'Vence hoje',body:'Confira seu app',url,tag:'mts-unique'})},waitUntil:(p:Promise<unknown>)=>waits.push(p)});await Promise.all(waits);expect(shown[0].options.data.url).toBe(url);expect(shown[0].options.tag).toBe('mts-unique');
 events.notificationclick({notification:{close:()=>{},data:{url}},waitUntil:(p:Promise<unknown>)=>waits.push(p)});await Promise.all(waits);expect(navigated).toBe('https://control.example.com'+url);
 events.push({data:{json:()=>({url:'https://evil.test'})},waitUntil:(p:Promise<unknown>)=>waits.push(p)});await Promise.all(waits);expect(shown[1].options.data.url).toBe('/notificacoes');expect(events.fetch).toBeTypeOf('function');
});
