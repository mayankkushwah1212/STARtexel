import {
  Controller,
  Get,
  Post,
  Param,
  ParseUUIDPipe,
  UseGuards,
  HttpCode,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AiService } from './ai.service';

type AuthenticatedUser = {
  id: string;
  role: Role;
};

@ApiTags('AI Matching')
@ApiBearerAuth('JWT-auth')
@Controller('ai')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AiController {
  constructor(private readonly ai: AiService) {}

  @Get('health')
  @Roles(Role.ADMIN, Role.DEPT, Role.STARTUP)
  health(@CurrentUser() user: AuthenticatedUser) {
    return this.ai.health(user);
  }

  @Get('challenges')
  @Roles(Role.ADMIN, Role.DEPT)
  challenges(@CurrentUser() user: AuthenticatedUser) {
    return this.ai.challenges(user);
  }

  @Get('challenges/:id/startups')
  @Roles(Role.ADMIN, Role.DEPT)
  matchStartups(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.ai.matchStartups(id, user);
  }

  @Get('recommendations')
  @Roles(Role.STARTUP)
  recommendations(@CurrentUser() user: AuthenticatedUser) {
    return this.ai.recommendations(user);
  }

  @Post('sync')
  @HttpCode(200)
  @Roles(Role.ADMIN)
  sync(@CurrentUser() user: AuthenticatedUser) {
    return this.ai.sync(user);
  }
}
