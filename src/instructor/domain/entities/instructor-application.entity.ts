import { InstructorApplicationInvalidTransitionException } from '../exceptions/instructor.exceptions';

export enum InstructorApplicationStatus {
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
}

export class InstructorApplication {
  private constructor(
    public readonly id: string,
    public readonly userId: string,
    public readonly status: InstructorApplicationStatus,
    public readonly reviewedBy: string | null,
    public readonly rejectionReason: string | null,
    public readonly submittedAt: Date,
    public readonly reviewedAt: Date | null,
    public readonly createdAt: Date,
    public readonly updatedAt: Date,
  ) {}

  static create(props: {
    id: string;
    userId: string;
    submittedAt?: Date;
    createdAt?: Date;
    updatedAt?: Date;
  }): InstructorApplication {
    return new InstructorApplication(
      props.id,
      props.userId,
      InstructorApplicationStatus.PENDING,
      null,
      null,
      props.submittedAt ?? new Date(),
      null,
      props.createdAt ?? new Date(),
      props.updatedAt ?? new Date(),
    );
  }

  approve(reviewedBy: string): InstructorApplication {
    if (this.status !== InstructorApplicationStatus.PENDING) {
      throw new InstructorApplicationInvalidTransitionException(
        this.status,
        InstructorApplicationStatus.APPROVED,
      );
    }
    return new InstructorApplication(
      this.id,
      this.userId,
      InstructorApplicationStatus.APPROVED,
      reviewedBy,
      null,
      this.submittedAt,
      new Date(),
      this.createdAt,
      new Date(),
    );
  }

  reject(reviewedBy: string, reason: string): InstructorApplication {
    if (this.status !== InstructorApplicationStatus.PENDING) {
      throw new InstructorApplicationInvalidTransitionException(
        this.status,
        InstructorApplicationStatus.REJECTED,
      );
    }
    return new InstructorApplication(
      this.id,
      this.userId,
      InstructorApplicationStatus.REJECTED,
      reviewedBy,
      reason,
      this.submittedAt,
      new Date(),
      this.createdAt,
      new Date(),
    );
  }

  static hydrate(props: {
    id: string;
    userId: string;
    status: InstructorApplicationStatus;
    reviewedBy: string | null;
    rejectionReason: string | null;
    submittedAt: Date;
    reviewedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
  }): InstructorApplication {
    return new InstructorApplication(
      props.id,
      props.userId,
      props.status,
      props.reviewedBy,
      props.rejectionReason,
      props.submittedAt,
      props.reviewedAt,
      props.createdAt,
      props.updatedAt,
    );
  }
}
