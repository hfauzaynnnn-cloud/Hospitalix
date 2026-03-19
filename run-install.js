const { execSync } = require('child_process');
try {
  execSync('pnpm install', { cwd: __dirname, stdio: 'inherit', timeout: 180000 });
} catch (e) {
  console.error('pnpm install failed:', e.message);
  process.exit(1);
}
