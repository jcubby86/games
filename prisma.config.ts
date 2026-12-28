import { definePrismaConfig } from 'prisma/config';

// Workspace-level Prisma config: only chooses which agents `prisma skills sync`
// writes skills for. The database config lives in nest/prisma.config.ts.
export default definePrismaConfig({
  skills: { agents: ['claude'] },
});
