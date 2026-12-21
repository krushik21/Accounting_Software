import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditAction, AuditService } from '../audit/audit.service.js';
import { PasswordService } from '../auth/password.service.js';
import { toPublicUser, type PublicUser, type RequestContext } from '../auth/auth.service.js';
import { AppError, ErrorCode } from '../common/error-codes.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** Admins manage other admins (REQ-AUTH-005). Every change is written to the security log. */
@Injectable()
export class AdminUsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly audit: AuditService,
  ) {}

  async list(): Promise<PublicUser[]> {
    const users = await this.prisma.user.findMany({ orderBy: { createdAt: 'asc' } });
    return users.map(toPublicUser);
  }

  async create(
    actorId: string,
    input: { email: string; fullName: string; password: string },
    ctx: RequestContext,
  ): Promise<PublicUser> {
    const email = input.email.trim().toLowerCase();
    const passwordHash = await this.passwords.hash(input.password);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            email,
            fullName: input.fullName.trim(),
            passwordHash,
            role: 'ADMIN',
            createdById: actorId,
          },
        });
        this.audit.record({
          action: AuditAction.ADMIN_CREATED,
          actorUserId: actorId,
          targetUserId: user.id,
          email,
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
        });
        return toPublicUser(user);
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new AppError(
          ErrorCode.DUPLICATE,
          'An admin with this email already exists',
          HttpStatus.CONFLICT,
          false,
          [{ field: 'email', issue: 'already exists' }],
        );
      }
      throw e;
    }
  }

  /** Lets an admin back in before their lock runs out (REQ-AUTH-008). */
  async unlock(actorId: string, targetId: string, ctx: RequestContext): Promise<PublicUser> {
    const target = await this.prisma.user.findUnique({ where: { id: targetId } });
    if (!target) throw new AppError(ErrorCode.NOT_FOUND, 'Admin not found', HttpStatus.NOT_FOUND);
    const updated = await this.prisma.user.update({
      where: { id: targetId },
      data: { failedLoginCount: 0, lockedUntil: null },
    });
    this.audit.record({
      action: AuditAction.LOGIN_UNLOCKED,
      actorUserId: actorId,
      targetUserId: targetId,
      email: target.email,
      correlationId: ctx.correlationId,
      ipAddress: ctx.ipAddress,
    });
    return toPublicUser(updated);
  }

  async setActive(
    actorId: string,
    targetId: string,
    isActive: boolean,
    ctx: RequestContext,
  ): Promise<PublicUser> {
    if (!isActive && actorId === targetId) {
      throw new AppError(
        ErrorCode.CONFLICT_STATE,
        'You cannot disable your own account',
        HttpStatus.CONFLICT,
      );
    }
    return this.prisma.$transaction(async (tx) => {
      const target = await tx.user.findUnique({ where: { id: targetId } });
      if (!target) throw new AppError(ErrorCode.NOT_FOUND, 'Admin not found', HttpStatus.NOT_FOUND);
      if (target.isActive === isActive) return toPublicUser(target);

      if (!isActive) {
        const activeAdmins = await tx.user.count({ where: { isActive: true, role: 'ADMIN' } });
        if (activeAdmins <= 1) {
          throw new AppError(
            ErrorCode.CONFLICT_STATE,
            'The last active admin cannot be disabled',
            HttpStatus.CONFLICT,
          );
        }
        // Disabling ends every session of that admin at once (REQ-AUTH-003).
        await tx.refreshSession.updateMany({
          where: { userId: targetId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
      const user = await tx.user.update({ where: { id: targetId }, data: { isActive } });
      this.audit.record({
        action: isActive ? AuditAction.ADMIN_ENABLED : AuditAction.ADMIN_DISABLED,
        actorUserId: actorId,
        targetUserId: targetId,
        correlationId: ctx.correlationId,
        ipAddress: ctx.ipAddress,
      });
      return toPublicUser(user);
    });
  }
}
