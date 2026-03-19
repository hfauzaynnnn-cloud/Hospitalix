const { execSync } = require('child_process');
try {
  const out = execSync('node node_modules/jest/bin/jest.js --no-coverage --forceExit 2>&1', {
    cwd: __dirname,
    timeout: 300000,
    encoding: 'utf8',
  });
  const lines = out.split('\n');
  // Only print Test Suites/Tests/Time summary lines
  const summary = lines.filter(l => /^(Test Suites|Tests|Snapshots|Time|Ran all|FAIL |PASS )/.test(l.trim()));
  console.log(summary.join('\n'));
  process.exit(0);
} catch (e) {
  const out = e.stdout || '';
  const lines = out.split('\n');
  const summary = lines.filter(l => /^(Test Suites|Tests|Snapshots|Time|Ran all|FAIL |PASS )/.test(l.trim()));
  console.log(summary.join('\n'));
  process.exit(e.status || 1);
}
