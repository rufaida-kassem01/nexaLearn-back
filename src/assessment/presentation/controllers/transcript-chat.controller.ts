import {
  BadRequestException,
  Body,
  Controller,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../../auth/presentation/guards/jwt-auth.guard';
import { CurrentUser } from '../../../auth/presentation/decorators/current-user.decorator';
import { TranscriptChatUseCase } from '../../application/use-cases/transcript-chat.use-case';
import { ChatMessageDto } from '../dtos/transcript-chat.dtos';

@ApiTags('Transcript')
@Controller('lessons/:lessonId/chat')
export class TranscriptChatController {
  constructor(private readonly chatUseCase: TranscriptChatUseCase) {}

  @Post()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Chat with the AI about the lesson transcript' })
  async sendMessage(
    @Param('lessonId') lessonIdRaw: string,
    @Body() dto: ChatMessageDto,
    @CurrentUser() user: { sub: string },
  ) {
    return this.chatUseCase.execute({
      lessonId: this.bigId(lessonIdRaw, 'lessonId'),
      userId: user.sub,
      message: dto.message,
    });
  }

  private bigId(value: string, field: string): bigint {
    if (!/^\d+$/.test(value)) {
      throw new BadRequestException(`${field} must be a numeric string.`);
    }
    return BigInt(value);
  }
}
