import { ApiProperty } from '@nestjs/swagger';
import { ApiBaseSuccessDto } from '../../../common/http/dto/api-envelope.dto';
import {
  CourseDetailsResponseDto,
  ListCoursesResponseDto,
  CourseResponseDto,
  LessonResponseDto,
  ModuleResponseDto,
} from '../../application/dtos/course-response.dto';

export class CreateCourseApiResponseDto extends ApiBaseSuccessDto {
  @ApiProperty({
    type: CourseResponseDto,
    description: 'Created course payload.',
  })
  data!: CourseResponseDto;
}

export class AddModuleApiResponseDto extends ApiBaseSuccessDto {
  @ApiProperty({
    type: ModuleResponseDto,
    description: 'Created module payload.',
  })
  data!: ModuleResponseDto;
}

export class AddLessonApiResponseDto extends ApiBaseSuccessDto {
  @ApiProperty({
    type: LessonResponseDto,
    description: 'Created lesson payload.',
  })
  data!: LessonResponseDto;
}

export class GetCourseApiResponseDto extends ApiBaseSuccessDto {
  @ApiProperty({
    type: CourseDetailsResponseDto,
    description: 'Course payload with nested modules and lessons.',
  })
  data!: CourseDetailsResponseDto;
}

export class ListCoursesApiResponseDto extends ApiBaseSuccessDto {
  @ApiProperty({
    type: ListCoursesResponseDto,
    description: 'Paginated list of courses with nested modules and lessons.',
  })
  data!: ListCoursesResponseDto;
}
