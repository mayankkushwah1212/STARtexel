import {
  Controller,
  Get,
  Query,
  Patch,
  Post,
  Param,
  Body,
  UseGuards,
  NotFoundException,
  ConflictException,
  BadRequestException,
  ParseUUIDPipe,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiResponse, ApiParam } from '@nestjs/swagger';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Role, UserStatus } from '@prisma/client';
import { CreateUserAdminDto } from './dto/create-user-admin.dto';
import * as bcrypt from 'bcrypt';

function sanitizeUser(user: any) {
  const { passwordHash, ...sanitized } = user;
  return sanitized;
}

@ApiTags('Admin')
@ApiBearerAuth('JWT-auth')
@Controller('admin/users')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
export class AdminUsersController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List registered users (ADMIN only)' })
  async listUsers(
    @Query('status') status?: UserStatus,
    @Query('role') role?: Role,
  ) {
    if (status && !Object.values(UserStatus).includes(status)) {
      throw new BadRequestException('Invalid user status.');
    }

    if (role && !Object.values(Role).includes(role)) {
      throw new BadRequestException('Invalid user role.');
    }

    const users = await this.prisma.user.findMany({
      where: {
        ...(status ? { status } : {}),
        ...(role ? { role } : {}),
      },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        phoneNumber: true,
        role: true,
        status: true,
        createdAt: true,
        startupId: true,
        departmentId: true,
        startup: true,
        department: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });

    return { users, count: users.length };
  }

  @Patch(':id/approve')
  @ApiOperation({ summary: 'Approve a PENDING user (ADMIN only)' })
  @ApiParam({ name: 'id', description: 'User UUID' })
  @ApiResponse({ status: 200, description: 'User approved and set to ACTIVE status' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden - ADMIN role required' })
  @ApiResponse({ status: 404, description: 'User not found' })
  async approveUser(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() adminUser?: any,
  ) {
    const user = await this.prisma.user.findUnique({
      where: { id },
    });

    if (!user) {
      throw new NotFoundException('User not found.');
    }

    if (user.status !== UserStatus.PENDING) {
      throw new ConflictException(
        'Only pending accounts can be approved.',
      );
    }

    if (user.role === Role.STARTUP && !user.startupId) {
      throw new BadRequestException(
        'Startup profile is missing.',
      );
    }

    if (user.role === Role.DEPT && !user.departmentId) {
      throw new BadRequestException(
        'Department association is missing.',
      );
    }

    const { entity: updatedUser } =
      await this.auditService.transitionState({
        entity: 'User',
        entityId: id,
        fromState: UserStatus.PENDING,
        toState: UserStatus.ACTIVE,
        actorId: adminUser?.id || null,
        action: 'USER_APPROVED',
        metadata: {
          email: user.email,
          role: user.role,
          startupId: user.startupId,
          startupVerified: user.role === Role.STARTUP,
          approvedAt: new Date().toISOString(),
        },
        updateFn: async (tx) => {
          const result = await tx.user.updateMany({
            where: {
              id,
              status: UserStatus.PENDING,
              startupId: user.startupId,
              departmentId: user.departmentId,
              role: user.role,
            },
            data: { status: UserStatus.ACTIVE },
          });

          if (result.count !== 1) {
            throw new ConflictException(
              'Account changed during approval. Please retry.',
            );
          }

          if (user.role === Role.STARTUP && user.startupId) {
            await tx.startup.update({
              where: { id: user.startupId },
              data: { verified: true },
            });
          }

          return tx.user.findUniqueOrThrow({
            where: { id },
            include: {
              startup: true,
              department: true,
            },
          });
        },
      });

    return {
      message: 'User approved successfully.',
      user: sanitizeUser(updatedUser),
    };
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Transition user status with hash-chained audit logging (ADMIN only)' })
  @ApiParam({ name: 'id', description: 'User UUID' })
  @ApiResponse({ status: 200, description: 'User status transitioned and audit logged' })
  @ApiResponse({ status: 400, description: 'Invalid status' })
  @ApiResponse({ status: 404, description: 'User not found' })
  async transitionUserStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body('status') newStatus: UserStatus,
    @CurrentUser() adminUser?: any,
  ) {
    const user = await this.prisma.user.findUnique({
      where: { id },
    });

    if (!user) {
      throw new NotFoundException(`User with ID ${id} not found.`);
    }

    if (!newStatus || !Object.values(UserStatus).includes(newStatus)) {
      throw new BadRequestException(`Invalid status: ${newStatus}`);
    }

    if (user.status === UserStatus.PENDING) {
      throw new BadRequestException(
        'Pending accounts must use the approval endpoint.',
      );
    }

    if (newStatus === UserStatus.PENDING) {
      throw new BadRequestException(
        'Existing accounts cannot return to pending status.',
      );
    }

    if (user.id === adminUser?.id) {
      throw new BadRequestException(
        'You cannot change your own account status.',
      );
    }

    if (user.status === newStatus) {
      throw new ConflictException(
        'Account already has this status.',
      );
    }

    if (newStatus === UserStatus.ACTIVE &&
        user.role === Role.STARTUP) {
      const startup = user.startupId
        ? await this.prisma.startup.findUnique({
            where: { id: user.startupId },
          })
        : null;

      if (!startup?.verified) {
        throw new BadRequestException(
          'Startup must be verified before activation.',
        );
      }
    }

    const previousStatus = user.status;

    const { entity: updatedUser } = await this.auditService.transitionState({
      entity: 'User',
      entityId: id,
      fromState: previousStatus,
      toState: newStatus,
      actorId: adminUser?.id || null,
      action: 'USER_STATUS_TRANSITION',
      metadata: {
        email: user.email,
        role: user.role,
      },
      updateFn: async (tx) => {
        const result = await tx.user.updateMany({
          where: { id, status: previousStatus },
          data: { status: newStatus },
        });

        if (result.count !== 1) {
          throw new ConflictException(
            'Account status changed. Please retry.',
          );
        }

        return tx.user.findUniqueOrThrow({
          where: { id },
        });
      },
    });

    return {
      message: `User status changed from ${previousStatus} to ${newStatus}.`,
      user: sanitizeUser(updatedUser),
    };
  }

  @Post()
  @ApiOperation({ summary: 'Create user account directly with any role (ADMIN only)' })
  @ApiResponse({ status: 201, description: 'User created successfully' })
  @ApiResponse({ status: 400, description: 'Validation error' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden - ADMIN role required' })
  @ApiResponse({ status: 409, description: 'Email already exists' })
  async createUser(@Body() dto: CreateUserAdminDto) {
    const normalizedEmail = dto.email.toLowerCase().trim();

    const existingUser = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (existingUser) {
      throw new ConflictException('A user with this email address already exists.');
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);

    const user = await this.prisma.user.create({
      data: {
        email: normalizedEmail,
        passwordHash,
        firstName: dto.firstName.trim(),
        lastName: dto.lastName.trim(),
        phoneNumber: dto.phoneNumber?.trim() || null,
        role: dto.role,
        status: dto.status || UserStatus.ACTIVE,
        departmentId: dto.departmentId || null,
        startupId: dto.startupId || null,
      },
    });

    return {
      message: 'User created successfully.',
      user: sanitizeUser(user),
    };
  }
}
