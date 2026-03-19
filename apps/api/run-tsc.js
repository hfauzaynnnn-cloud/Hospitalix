const { execSync } = require('child_process');
try {
  const out = execSync('node node_modules/typescript/bin/tsc --noEmit 2>&1', {
    cwd: __dirname,
    timeout: 120000,
    encoding: 'utf8',
  });
  console.log(out || 'tsc --noEmit succeeded with no errors');
  process.exit(0);
} catch (e) {
  console.log(e.stdout || '');
  console.error(e.stderr || '');
  process.exit(e.status || 1);
}
