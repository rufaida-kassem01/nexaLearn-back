export interface CourseExternalReferencesValidator {
  instructorExists(instructorId: bigint): Promise<boolean>;
  categoryExists(categoryId: bigint): Promise<boolean>;
}

export const COURSE_EXTERNAL_REFERENCES_VALIDATOR = Symbol(
  'COURSE_EXTERNAL_REFERENCES_VALIDATOR',
);
