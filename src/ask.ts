/** Reads one line from the terminal, showing only a * for each character. */
export function askSecret(question: string): Promise<string> {
  const input = process.stdin;
  if (!input.isTTY) return Promise.reject(new Error('no terminal to type the key in'));
  return new Promise((resolve, reject) => {
    let typed = '';
    const done = (finish: () => void): void => {
      input.off('data', onData);
      input.setRawMode(false);
      input.pause();
      process.stderr.write('\n');
      finish();
    };
    const onData = (chunk: string): void => {
      for (const char of chunk) {
        if (char === '\r' || char === '\n') return done(() => resolve(typed.trim()));
        if (char === '\u0003') return done(() => reject(new Error('cancelled')));
        if (char === '\u007f' || char === '\b') {
          if (typed) process.stderr.write('\b \b');
          typed = typed.slice(0, -1);
        } else if (char === '\u0016') {
          // some terminals send Ctrl+V as a key instead of pasting
          process.stderr.write('\n(Ctrl+V did not paste here: right-click to paste)\n' + question + '*'.repeat(typed.length));
        } else if (char >= ' ') {
          typed += char;
          process.stderr.write('*');
        }
      }
    };
    process.stderr.write(question);
    input.setEncoding('utf8');
    input.setRawMode(true);
    input.on('data', onData);
    input.resume();
  });
}
