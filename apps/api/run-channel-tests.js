const { execSync } = require('child_process');
const suites = [
  'channel-reconciliation.service',
  'channel-flow.integration',
  'booking-com-adapter',
];
for (const s of suites) {
  console.log('\n' + '='.repeat(70));
  console.log('RUNNING: ' + s);
  console.log('='.repeat(70));
  try {
    const out = execSync(
      `node node_modules/jest/bin/jest.js --no-coverage --forceExit --testPathPattern="${s}" 2>&1`,
      { cwd: __dirname, timeout: 120000, encoding: 'utf8' }
    );
    console.log(out.split('\n').slice(-20).join('\n'));
  } catch (e) {
    const out = e.stdout || '';
    const lines = out.split('\n');
    // Print the failure details - last 60 lines
    console.log(lines.slice(-60).join('\n'));
  }
}
