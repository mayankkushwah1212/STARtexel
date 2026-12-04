import { Controller, Get, HttpCode, HttpStatus, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiQuery, ApiBearerAuth } from '@nestjs/swagger';
import { AuditService } from './audit.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Role } from '@prisma/client';

@ApiTags('Audit')
@ApiBearerAuth('JWT-auth')
@Controller('audit')
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Get('verify')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.AUDITOR, Role.ADMIN)
  @ApiOperation({
    summary: 'Verify cryptographic integrity of the audit log SHA-256 hash chain and external anchors',
    description:
      'Lists external S3/MinIO Object Lock anchors before taking a REPEATABLE READ DB snapshot, verifies every hash link ordered by seq, checks all earlier anchors, flags delete markers or conflicting versions, and reports VERIFIED, TAMPERED, or INDETERMINATE.',
  })
  @ApiResponse({
    status: 200,
    description: 'Chain verification result (VERIFIED, TAMPERED, or INDETERMINATE)',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden - AUDITOR or ADMIN role required' })
  async verifyChain() {
    return this.auditService.verifyChain();
  }

  @Get('logs')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.AUDITOR, Role.ADMIN)
  @ApiOperation({ summary: 'Retrieve recent audit log records ordered by seq DESC' })
  @ApiQuery({ name: 'limit', required: false, type: Number, description: 'Number of records (default 50)' })
  @ApiResponse({ status: 200, description: 'List of recent audit logs' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden - AUDITOR or ADMIN role required' })
  async getRecentLogs(@Query('limit') limit?: string) {
    const parsedLimit = limit ? parseInt(limit, 10) : 50;
    return this.auditService.getRecentLogs(parsedLimit);
  }

  @Post('anchors/requeue')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.AUDITOR, Role.ADMIN)
  @ApiOperation({
    summary: 'Safely requeue FAILED_PERMANENT audit anchor outbox entries',
    description:
      'Verifies each FAILED_PERMANENT outbox row still matches its audit_logs record and resets it to PENDING for retry. CONFLICT entries are never requeued.',
  })
  @ApiResponse({ status: 200, description: 'Requeue summary (requeuedCount, conflictCount)' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden - AUDITOR or ADMIN role required' })
  async requeueFailedAnchors(@CurrentUser() user: any) {
    return this.auditService.requeueFailedAnchors(user?.id);
  }
}
