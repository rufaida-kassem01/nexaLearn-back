import { ApiProperty } from '@nestjs/swagger';

export class StreakResponseDto {
  @ApiProperty({ example: 3 })
  currentStreak!: number;

  @ApiProperty({ nullable: true, example: '2026-04-19T00:00:00.000Z' })
  lastActiveAt!: string | null;
}

