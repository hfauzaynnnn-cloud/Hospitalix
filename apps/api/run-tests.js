const { execSync } = require('child_process');
try {
  execSync('node node_modules/jest/bin/jest.js --testPathPattern="housekeeping" --no-coverage --verbose', {
    cwd: __dirname,
    stdio: 'inherit',
    timeout: 120000,
  });
} catch (e) {
  // jest exits with code 1 if tests fail, output is already printed via stdio inherit
  process.exit(e.status || 1);
}
