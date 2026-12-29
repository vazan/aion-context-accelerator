const {DatabaseSync}=require('node:sqlite');const d=new DatabaseSync(':memory:');
d.exec("create virtual table t using fts5(x);create virtual table g using fts5(x,tokenize='trigram')");
d.prepare('insert into g values(?)').run('src/utils/foo.ts');
const hits=d.prepare('select count(*) n from g where g match ?').get('"tils/f"').n;
let raw='ok';try{d.prepare('select count(*) n from g where g match ?').get('tils/f')}catch(e){raw=e.message}
console.log(process.platform,process.arch,process.version,'sqlite',d.prepare('select sqlite_version() v').get().v,'fts5+trigram quoted hits',hits,'| unquoted:',raw);
