import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { StreakHandler } from './infrastructure/events/streak.handler';
import { StreakController } from './presentation/streak.controller';

@Module({
  imports: [PrismaModule],
  controllers: [StreakController],
  providers: [StreakHandler],
})
export class StreakModule {}

