const { execSync } = require('child_process');
try {
  const out = execSync('node node_modules/jest/bin/jest.js --no-coverage --forceExit 2>&1', {
    cwd: __dirname,
    timeout: 300000,
    encoding: 'utf8',
  });
  console.log(out);
  process.exit(0);
} catch (e) {
  if (e.stdout) process.stdout.write(e.stdout);
  if (e.stderr) process.stderr.write(e.stderr);
  process.exit(e.status || 1);
}
