const { execSync } = require('child_process');
try {
  execSync('node node_modules/prisma/build/index.js generate', {
    cwd: __dirname,
    stdio: 'inherit',
    timeout: 120000,
  });
} catch (e) {
  console.error('prisma generate failed:', e.message);
  process.exit(1);
}
