import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { User, Prisma } from '@hospitalix/prisma';

@Injectable()
export class UsersService {
  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
  ) {}

  async findByEmail(email: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { email } });
  }

  async findById(id: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { id } });
  }

  async create(data: Prisma.UserCreateInput, actorId?: string): Promise<User> {
    const existing = await this.findByEmail(data.email);
    if (existing) throw new ConflictException('Email already in use');

    const user = await this.prisma.user.create({ data });

    if (actorId) {
      await this.audit.recordEvent({
        actorId,
        action: 'CREATE',
        entityType: 'user',
        entityId: user.id,
        afterState: user as unknown as Record<string, unknown>,
      });
    }

    return user;
  }
}
