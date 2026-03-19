const { execSync } = require('child_process');
try {
  const out = execSync('node node_modules/jest/bin/jest.js --no-coverage --forceExit 2>&1', {
    cwd: __dirname,
    timeout: 300000,
    encoding: 'utf8',
  });
  // Print only the last 80 lines (summary)
  const lines = out.split('\n');
  console.log(lines.slice(-80).join('\n'));
  process.exit(0);
} catch (e) {
  const out = e.stdout || '';
  const lines = out.split('\n');
  // Print last 100 lines to get the summary
  console.log(lines.slice(-100).join('\n'));
  process.exit(e.status || 1);
}
