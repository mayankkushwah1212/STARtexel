import {
  Injectable,
  BadRequestException,
  ConflictException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../prisma/prisma.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { Prisma, Role, UserStatus, StartupStage } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { ConfigService } from '@nestjs/config';
import { JwtPayload } from './strategies/jwt.strategy';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService?: ConfigService,
  ) {
    const secret = this.configService?.get<string>('JWT_SECRET') || process.env.JWT_SECRET;
    if (!secret) {
      throw new Error('JWT_SECRET environment variable is missing.');
    }
  }

  async register(dto: RegisterDto) {
    if (dto.role && dto.role !== Role.STARTUP) {
      throw new BadRequestException(
        'Public registration only allows STARTUP accounts.',
      );
    }

    const normalizedEmail = dto.email.trim().toLowerCase();
    const registrationNumber = dto.registrationNumber.trim().toUpperCase();

    if (Buffer.byteLength(dto.password, 'utf8') > 72) {
      throw new BadRequestException(
        'Password must not exceed 72 bytes.',
      );
    }

    if (dto.description.trim().length < 10) {
      throw new BadRequestException(
        'Startup description must contain at least 10 characters.',
      );
    }

    const existingUser = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (existingUser) {
      throw new ConflictException(
        'A user with this email address already exists.',
      );
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);

    try {
      return await this.prisma.$transaction(async (tx) => {
        const startup = await tx.startup.create({
          data: {
            name: dto.startupName.trim(),
            registrationNumber,
            industry: dto.industry.trim(),
            description: dto.description.trim(),
            stage: dto.stage ?? StartupStage.EARLY_STAGE,
            website: dto.website?.trim() || null,
            headquarters: dto.headquarters?.trim() || null,
            verified: false,
          },
        });

        const user = await tx.user.create({
          data: {
            email: normalizedEmail,
            passwordHash,
            firstName: dto.firstName.trim(),
            lastName: dto.lastName.trim(),
            phoneNumber: dto.phoneNumber?.trim() || null,
            role: Role.STARTUP,
            status: UserStatus.PENDING,
            startupId: startup.id,
            departmentId: null,
          },
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            role: true,
            status: true,
            startupId: true,
            createdAt: true,
          },
        });

        return {
          message:
            'Registration successful. Account is pending administrator approval.',
          user,
          startup: {
            id: startup.id,
            name: startup.name,
            verified: startup.verified,
          },
        };
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'Email or startup registration number already exists.',
        );
      }

      throw error;
    }
  }

  async login(dto: LoginDto) {
    const normalizedEmail = dto.email.toLowerCase().trim();

    const user = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (!user) {
      throw new UnauthorizedException('Invalid email or password.');
    }

    const isPasswordValid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid email or password.');
    }

    // Verify account status
    if (user.status === UserStatus.PENDING) {
      throw new UnauthorizedException('Your account is pending administrator approval.');
    }

    if (user.status === UserStatus.INACTIVE || user.status === UserStatus.SUSPENDED) {
      throw new UnauthorizedException('Your account has been deactivated or suspended.');
    }

    // Generate JWT token
    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      status: user.status,
      departmentId: user.departmentId,
      startupId: user.startupId,
    };

    const accessToken = this.jwtService.sign(payload);

    // Update lastLoginAt
    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    // Return sanitized response (never returning passwordHash)
    return {
      accessToken,
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        role: user.role,
        status: user.status,
        departmentId: user.departmentId,
        startupId: user.startupId,
      },
    };
  }

  async getProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        department: true,
        startup: true,
      },
    });

    if (!user) {
      throw new UnauthorizedException('User not found.');
    }

    const { passwordHash, ...sanitized } = user;
    return sanitized;
  }
}
