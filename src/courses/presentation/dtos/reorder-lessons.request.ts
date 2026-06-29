import { ApiProperty } from '@nestjs/swagger';
import { ArrayMinSize, IsArray, IsString } from 'class-validator';

export class ReorderLessonsRequestDto {
  @ApiProperty({
    example: ['410', '411', '412'],
    description: 'Full ordered list of lesson ids for the module.',
  })
  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  lessonIdsInOrder: string[];
}
