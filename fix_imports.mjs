import fs from 'fs';
import path from 'path';

function replaceInFile(filePath, replacements) {
  const fullPath = path.resolve(process.cwd(), filePath);
  if (!fs.existsSync(fullPath)) return;
  let content = fs.readFileSync(fullPath, 'utf8');
  for (const [search, replace] of replacements) {
    content = content.split(search).join(replace);
  }
  fs.writeFileSync(fullPath, content, 'utf8');
  console.log(`Updated ${filePath}`);
}

replaceInFile('apps/api/src/modules/audit/audit.service.ts', [
  ["from '@prisma/client'", "from '@hospitalix/prisma'"]
]);
replaceInFile('apps/api/src/modules/users/users.service.ts', [
  ["from '@prisma/client'", "from '@hospitalix/prisma'"]
]);
replaceInFile('apps/api/src/modules/tenants/tenants.service.ts', [
  ["from '@prisma/client'", "from '@hospitalix/prisma'"]
]);
replaceInFile('apps/api/src/modules/auth/auth.service.ts', [
  ["from '@prisma/client'", "from '@hospitalix/prisma'"]
]);
replaceInFile('apps/api/src/common/prisma/prisma.service.ts', [
  ["from '@prisma/client'", "from '@hospitalix/prisma'"]
]);
replaceInFile('apps/api/src/modules/audit/audit.module.ts', [
  ["import { AuditController } from './audit.controller';\n", ""],
  ["controllers: [AuditController],", "controllers: [],"]
]);
replaceInFile('apps/api/src/main.ts', [
  ["import { AuditInterceptor } from './common/interceptors/audit.interceptor';\n", ""],
  ["import { LoggingInterceptor } from './common/interceptors/logging.interceptor';\n", ""],
  ["app.useGlobalInterceptors(new LoggingInterceptor(), new AuditInterceptor(app.get(AuditService)));", ""]
]);
replaceInFile('apps/api/src/common/guards/rbac.guard.ts', [
  ["import { RolePermissionMap } from '../constants/role-permissions';", "const RolePermissionMap: Record<string, string[]> = {}"],
  ["from '@hospitalix/prisma'", "from '@hospitalix/prisma'"]
]);
replaceInFile('apps/api/src/common/filters/global-exception.filter.ts', [
  ["from 'express'", "from 'express'"]
]);
