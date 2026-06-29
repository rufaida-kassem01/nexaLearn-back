import { Controller, Get, NotFoundException, Param, UseGuards } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PrismaService } from '../../../prisma/prisma.service';
import { PipelineHmacGuard } from '../guards/pipeline-hmac.guard';

@ApiTags('Internal')
@Controller('internal')
export class GenerationJobStatusController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('generation-jobs/:id')
  @UseGuards(PipelineHmacGuard)
  @ApiOperation({
    summary: 'Poll generation job status',
    description:
      'Returns the current state of a GenerationJob. Used by the poll-fallback ' +
      'reconciler when the pipeline callback is missed. HMAC-guarded.',
  })
  @ApiOkResponse({
    schema: {
      example: {
        success: true,
        data: {
          id: 'b1c1f0e2-9a3e-4f7a-8d21-0c9a7d2e4f10',
          lessonId: '10472',
          videoAssetId: 'v_a1b2c3d4',
          status: 'PROCESSING',
          externalJobId: 'px_7f3a91',
          attempt: 1,
          failureReason: null,
          createdAt: '2026-06-14T12:00:00.000Z',
          updatedAt: '2026-06-14T12:00:05.000Z',
        },
        error: null,
      },
    },
  })
  @ApiNotFoundResponse({ description: 'Job not found' })
  async getJobStatus(@Param('id') id: string) {
    const job = await this.prisma.generationJob.findUnique({ where: { id } });
    if (!job) throw new NotFoundException('GenerationJob not found');
    return {
      success: true,
      data: {
        id: job.id,
        lessonId: job.lessonId.toString(),
        videoAssetId: job.videoAssetId,
        status: job.status,
        externalJobId: job.externalJobId,
        attempt: job.attempt,
        failureReason: job.failureReason,
        createdAt: job.createdAt.toISOString(),
        updatedAt: job.updatedAt.toISOString(),
      },
      error: null,
    };
  }
}
