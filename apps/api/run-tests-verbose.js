const { execSync } = require('child_process');
try {
  execSync('node node_modules/jest/bin/jest.js --testPathPattern="housekeeping" --no-coverage --verbose 2>&1', {
    cwd: __dirname,
    stdio: ['pipe', 'pipe', 'pipe'],
    timeout: 120000,
  });
} catch (e) {
  // Print stdout
  if (e.stdout) process.stdout.write(e.stdout);
  if (e.stderr) process.stderr.write(e.stderr);
  process.exit(e.status || 1);
}
