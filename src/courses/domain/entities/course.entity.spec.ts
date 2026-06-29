import {
  CourseEntity,
  CourseLevel,
  CourseStatus,
} from './course.entity';

function makeCourse(): CourseEntity {
  return new CourseEntity({
    id: 1n,
    instructorId: 2n,
    categoryId: null,
    title: 'DDD Course',
    subtitle: null,
    description: null,
    language: 'en',
    level: CourseLevel.BEGINNER,
    thumbnailUrl: null,
    previewVideoUrl: null,
    status: CourseStatus.DRAFT,
    isFree: false,
    basePrice: 10,
    ratingAvg: 0,
    totalEnrollments: 0,
    isDeleted: false,
    version: 0,
    createdAt: new Date(),
    updatedAt: new Date(),
    modules: [],
    loadedScopes: ['modules', 'lessons'],
  });
}

describe('CourseEntity', () => {
  it('emits module and lesson domain events', () => {
    const course = makeCourse();
    const module = course.addModule({
      title: 'M1',
      orderIndex: 1,
    });
    module.id = 10n;
    course.addLesson(10n, {
      title: 'L1',
      orderIndex: 1,
    });

    const events = course.pullDomainEvents();
    expect(events.map((e) => e.eventName)).toEqual([
      'courses.module.added',
      'courses.lesson.added',
    ]);
  });

  it('reorders modules safely', () => {
    const course = makeCourse();
    const m1 = course.addModule({ title: 'M1', orderIndex: 1 });
    const m2 = course.addModule({ title: 'M2', orderIndex: 2 });
    m1.id = 11n;
    m2.id = 12n;

    course.reorderModules(['12', '11']);

    expect(course.getModules().map((m) => m.orderIndex)).toEqual([1, 2]);
    expect(course.getModules().map((m) => m.id?.toString())).toEqual([
      '12',
      '11',
    ]);
  });

  it('soft-deletes modules without physical removal', () => {
    const course = makeCourse();
    const m1 = course.addModule({ title: 'M1', orderIndex: 1 });
    const m2 = course.addModule({ title: 'M2', orderIndex: 2 });
    m1.id = 11n;
    m2.id = 12n;

    course.removeModule(11n);

    expect(course.getModules().map((m) => m.id?.toString())).toEqual(['12']);
  });
});
