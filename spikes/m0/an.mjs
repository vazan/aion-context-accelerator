import {readFileSync,readdirSync} from 'node:fs';
const clip=(v)=>typeof v==='string'?(v.length>120?`<str ${v.length}> ${JSON.stringify(v.slice(0,90))}`:JSON.stringify(v)):v&&typeof v==='object'?(Array.isArray(v)?`[${v.slice(0,4).map(clip).join(', ')}]`:'{'+Object.entries(v).map(([k,x])=>k+': '+clip(x)).join(', ')+'}'):String(v);
console.log('### hook payloads (capture)');
for(const f of readdirSync('out').filter(f=>f.endsWith('capture.json')).sort()){const d=JSON.parse(readFileSync('out/'+f));console.log(d.hook_event_name,d.tool_name,'keys='+Object.keys(d).join(','));console.log('   response:',clip(d.tool_response??d.error))}
for(const m of ['capture','replace']){console.log('### what the model received:',m);const ids={};
for(const l of readFileSync(m+'.jsonl','utf8').split('\n').filter(Boolean)){const e=JSON.parse(l);const c=e.message?.content;if(!Array.isArray(c))continue;for(const b of c){if(b.type==='tool_use')ids[b.id]=b.name;if(b.type==='tool_result')console.log(' ',ids[b.tool_use_id],b.is_error?'(error)':'',clip(typeof b.content==='string'?b.content:JSON.stringify(b.content)))}}}
