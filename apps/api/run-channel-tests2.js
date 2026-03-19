const { execSync } = require('child_process');
const suites = [
  'channel-reconciliation.service',
  'channel-flow.integration',
  'booking-com-adapter',
];
let allPass = true;
for (const s of suites) {
  console.log('\n' + '='.repeat(70));
  console.log('RUNNING: ' + s);
  console.log('='.repeat(70));
  try {
    const out = execSync(
      `node node_modules/jest/bin/jest.js --no-coverage --forceExit --testPathPattern="${s}" 2>&1`,
      { cwd: __dirname, timeout: 120000, encoding: 'utf8' }
    );
    const lines = out.split('\n');
    const summaryLines = lines.filter(l => /^(PASS |FAIL |Test Suites|Tests|Time)/.test(l.trim()));
    console.log(summaryLines.join('\n'));
  } catch (e) {
    allPass = false;
    const out = e.stdout || '';
    const lines = out.split('\n');
    // Get FAIL lines and error details
    const failLines = lines.filter(l => /^(PASS |FAIL |Test Suites|Tests|Time|●)/.test(l.trim()));
    console.log(failLines.join('\n'));
    // Also get the actual error (lines between ● and at Object)
    const errorStart = lines.findIndex(l => l.trim().startsWith('●'));
    if (errorStart >= 0) {
      console.log('\nError detail:');
      for (let i = errorStart; i < Math.min(errorStart + 30, lines.length); i++) {
        console.log(lines[i]);
      }
    }
  }
}
process.exit(allPass ? 0 : 1);
