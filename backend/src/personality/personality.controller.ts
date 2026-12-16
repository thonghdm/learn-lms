import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { PageQueryDto } from '../admin/programs/program.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { hasPermission, RbacService } from '../rbac/rbac.service';
import { PersonalityAttemptService } from './personality-attempt.service';
import { PersonalityPreferencesService } from './personality-preferences.service';
import {
  PersonalityConsentDto,
  PersonalityInvitationDto,
  SavePersonalityAnswerDto,
} from './personality.dto';

type ActorRequest = { user: { id: string } };

@Controller('personality')
@UseGuards(JwtAuthGuard)
export class PersonalityController {
  constructor(
    private readonly attempts: PersonalityAttemptService,
    private readonly preferences: PersonalityPreferencesService,
    private readonly rbac: RbacService,
  ) {}

  @Get('admin-access')
  @Header('Cache-Control', 'no-store')
  async adminAccess(@Req() { user }: ActorRequest) {
    const actor = await this.rbac.user(user.id);
    if (!(await this.rbac.hasActiveAcademicMembership(user.id))) {
      return {
        questions: false,
        createQuestion: false,
        editQuestion: false,
        assessments: false,
        createVersion: false,
        editVersion: false,
        publish: false,
        reports: false,
        settings: false,
        editSettings: false,
      };
    }
    return {
      questions: hasPermission(actor, 'personality_question', 'view'),
      createQuestion: hasPermission(actor, 'personality_question', 'create'),
      editQuestion: hasPermission(actor, 'personality_question', 'update'),
      assessments: hasPermission(actor, 'personality_assessment', 'view'),
      createVersion: hasPermission(actor, 'personality_assessment', 'create'),
      editVersion: hasPermission(actor, 'personality_assessment', 'update'),
      publish: hasPermission(actor, 'personality_assessment', 'publish'),
      reports: hasPermission(actor, 'personality_report', 'view'),
      settings: hasPermission(actor, 'personality_settings', 'view'),
      editSettings: hasPermission(actor, 'personality_settings', 'update'),
    };
  }

  @Get('overview')
  @Header('Cache-Control', 'no-store')
  overview(@Req() { user }: ActorRequest) {
    return this.preferences.overview(user.id);
  }

  @Post('invitation/check')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  invitation(@Req() { user }: ActorRequest) {
    return this.preferences.overview(user.id, true);
  }

  @Post('invitation/shown')
  @HttpCode(204)
  invitationShown(@Req() { user }: ActorRequest) {
    return this.preferences.markInvitationShown(user.id);
  }

  @Put('invitation')
  @HttpCode(204)
  decision(
    @Req() { user }: ActorRequest,
    @Body() dto: PersonalityInvitationDto,
  ) {
    return this.preferences.decision(user.id, dto.decision);
  }

  @Put('consent')
  @HttpCode(204)
  consent(@Req() { user }: ActorRequest, @Body() dto: PersonalityConsentDto) {
    return this.preferences.share(user.id, dto.shareAggregates);
  }

  @Delete('data')
  @HttpCode(204)
  erase(@Req() { user }: ActorRequest) {
    return this.preferences.erase(user.id);
  }

  @Post('attempts')
  @Header('Cache-Control', 'no-store')
  start(@Req() { user }: ActorRequest) {
    return this.attempts.start(user.id);
  }

  @Get('attempts/:id')
  @Header('Cache-Control', 'no-store')
  read(@Req() { user }: ActorRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.attempts.read(user.id, id);
  }

  @Put('attempts/:id/answers/:itemId')
  @Header('Cache-Control', 'no-store')
  save(
    @Req() { user }: ActorRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() dto: SavePersonalityAnswerDto,
  ) {
    return this.attempts.save(user.id, id, itemId, dto);
  }

  @Post('attempts/:id/submit')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  submit(
    @Req() { user }: ActorRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.attempts.submit(user.id, id);
  }

  @Get('history')
  @Header('Cache-Control', 'no-store')
  history(@Req() { user }: ActorRequest, @Query() dto: PageQueryDto) {
    return this.attempts.history(user.id, dto.page ?? 1, dto.pageSize ?? 20);
  }

  @Get('results/:id')
  @Header('Cache-Control', 'no-store')
  result(
    @Req() { user }: ActorRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.attempts.result(user.id, id);
  }
}
