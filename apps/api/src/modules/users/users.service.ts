import { Injectable } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service';

export type UserStatus = 'active' | 'suspended' | 'pending';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  findByEmail(email: string) {
    return this.prisma.user.findUnique({ where: { email } });
  }

  findById(id: string) {
    return this.prisma.user.findUnique({ where: { id } });
  }

  async createUser(input: {
    email: string;
    password: string;
    status?: UserStatus;
  }) {
    const passwordHash = await bcrypt.hash(input.password, 10);
    return this.prisma.user.create({
      data: {
        id: crypto.randomUUID(),
        email: input.email,
        passwordHash,
        status: input.status ?? 'active',
      },
    });
  }
}

import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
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
      await this.audit.log({
        actorId,
        action: 'CREATE',
        entityType: 'user',
        entityId: user.id,
        after: user as unknown as Record<string, any>,
      });
    }

    return user;
  }
}
