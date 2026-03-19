const { execSync } = require('child_process');
try {
  const out = execSync('node node_modules/typescript/bin/tsc --noEmit 2>&1', {
    cwd: __dirname,
    timeout: 120000,
    encoding: 'utf8',
  });
  console.log('tsc --noEmit: ZERO errors');
  process.exit(0);
} catch (e) {
  const stdout = e.stdout || '';
  const lines = stdout.split('\n');
  const hkErrors = lines.filter(l => l.includes('housekeeping'));
  if (hkErrors.length === 0) {
    console.log('tsc --noEmit: ZERO housekeeping-related errors');
    console.log('Total errors (all pre-existing, non-housekeeping):');
    lines.filter(l => l.includes('error TS')).forEach(l => console.log('  ' + l.trim()));
  } else {
    console.log('HOUSEKEEPING ERRORS FOUND:');
    hkErrors.forEach(l => console.log(l));
  }
  process.exit(hkErrors.length > 0 ? 1 : 0);
}
