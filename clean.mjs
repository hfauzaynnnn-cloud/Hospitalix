import fs from 'fs';
import path from 'path';

const dirsToRemove = [
  'apps/api/src/modules/reservations',
  'apps/api/src/modules/folios',
  'apps/api/src/modules/channels',
  'apps/api/src/common/constants/role-permissions.ts',
];

for (const dir of dirsToRemove) {
  const fullPath = path.resolve(process.cwd(), dir);
  if (fs.existsSync(fullPath)) {
    fs.rmSync(fullPath, { recursive: true, force: true });
    console.log(`Removed: ${fullPath}`);
  }
}
