const m=process.argv[2];
if(m==='small') console.log('SMALL_ORIGINAL line one\nline two');
if(m==='big') for(let i=0;i<1500;i++) console.log(`BIG line ${String(i).padStart(5,'0')} ${'x'.repeat(30)}`);
if(m==='fail'){console.log('FAIL_ORIGINAL test output');console.error('Error: boom');process.exit(3)}
