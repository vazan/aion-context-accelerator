// Aggregate sizes and usage from Claude Code transcripts. Prints numbers only, never content.
import {readFileSync,readdirSync,statSync} from 'node:fs'; import path from 'node:path';
const walk=(d)=>readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(d,e.name)):e.name.endsWith('.jsonl')?[path.join(d,e.name)]:[]);
const files=process.argv.slice(2).flatMap(a=>statSync(a).isDirectory()?walk(a):[a]);
const tools={},usage=new Map(),names=new Map();let chars={tool_result:0,user_text:0,assistant_text:0,thinking:0,tool_use:0};
for(const f of files)for(const l of readFileSync(f,'utf8').split('\n')){if(!l)continue;let e;try{e=JSON.parse(l)}catch{continue}
 const m=e.message;if(!m)continue;if(m.usage&&m.id)usage.set(m.id,{model:m.model,...m.usage});
 const c=typeof m.content==='string'?[{type:'text',text:m.content}]:m.content??[];
 for(const b of c){if(b.type==='tool_use'){names.set(b.id,b.name);chars.tool_use+=JSON.stringify(b.input).length}
  else if(b.type==='tool_result'){const n=(typeof b.content==='string'?b.content:JSON.stringify(b.content??'')).length;const t=names.get(b.tool_use_id)??'?';const k=t.startsWith('mcp__')?'mcp':t;const x=tools[k]??={calls:0,chars:0,errors:0,errChars:0,over2k:0};x.calls++;x.chars+=n;if(b.is_error){x.errors++;x.errChars+=n}if(n>2000)x.over2k+=n;chars.tool_result+=n}
  else if(b.type==='text')chars[m.role==='user'?'user_text':'assistant_text']+=b.text.length;else if(b.type==='thinking')chars.thinking+=b.thinking.length}}
const s={requests:usage.size,input:0,w5:0,w1:0,read:0,output:0};const models={};
for(const u of usage.values()){s.input+=u.input_tokens??0;const w1=u.cache_creation?.ephemeral_1h_input_tokens??0;s.w1+=w1;s.w5+=(u.cache_creation_input_tokens??0)-w1;s.read+=u.cache_read_input_tokens??0;s.output+=u.output_tokens??0;models[u.model]=(models[u.model]??0)+1}
console.log(JSON.stringify({files:files.length,usage:s,models,chars,tools}));
