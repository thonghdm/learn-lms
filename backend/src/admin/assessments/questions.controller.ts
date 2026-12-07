import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { PermissionsGuard } from '../../rbac/permissions.guard';
import { RequirePermission } from '../../rbac/permissions.decorator';
import {
  CreateQuestionDto,
  GenerateQuestionsDto,
  ImportQuestionsDto,
  QuestionsQueryDto,
  UpdateQuestionDto,
} from './question.dto';
import {
  QuestionImportService,
  questionTemplate,
} from './question-import.service';
import { QuestionsService } from './questions.service';

@Controller('admin/questions')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class QuestionsController {
  constructor(
    private readonly service: QuestionsService,
    private readonly importer: QuestionImportService,
  ) {}
  @Get()
  @RequirePermission('quiz', 'view')
  list(@Query() query: QuestionsQueryDto) {
    return this.service.list(query);
  }
  @Post()
  @RequirePermission('quiz', 'create')
  create(@Req() req, @Body() dto: CreateQuestionDto) {
    return this.service.create(req.user.id, dto);
  }
  @Patch(':id')
  @RequirePermission('quiz', 'update')
  update(@Param('id') id: string, @Body() dto: UpdateQuestionDto) {
    return this.service.update(id, dto);
  }
  @Delete(':id')
  @RequirePermission('quiz', 'delete')
  remove(@Param('id') id: string, @Query('force') force?: string) {
    return this.service.remove(id, force === 'true');
  }
  @Get('import-template')
  @RequirePermission('quiz', 'view')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header(
    'Content-Disposition',
    'attachment; filename="question-import-template.csv"',
  )
  template() {
    return questionTemplate;
  }
  @Post('import/preview')
  @RequirePermission('quiz', 'create')
  preview(@Body() dto: ImportQuestionsDto) {
    return this.importer.preview(dto);
  }
  @Post('import/commit')
  @RequirePermission('quiz', 'create')
  commit(@Req() req, @Body() dto: ImportQuestionsDto) {
    return this.importer.commit(req.user.id, dto);
  }
  @Post('ai-generate')
  @RequirePermission('quiz', 'create')
  generate(@Req() req, @Body() dto: GenerateQuestionsDto) {
    return this.service.generate(req.user.id, dto);
  }
}
