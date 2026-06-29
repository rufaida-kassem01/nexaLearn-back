import { EnrollmentStatus } from '../enrollment-status';
import {
  EnrollmentNotActiveException,
  InvalidEnrollmentTransitionException,
} from '../exceptions/enrollment.exceptions';
export { EnrollmentStatus } from '../enrollment-status';

export interface EnrollmentProps {
  id: string;
  userId: string;
  courseId: bigint;
  status: EnrollmentStatus;
  activatedAt: Date | null;
  cancelledAt: Date | null;
  refundedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export class EnrollmentEntity {
  readonly id: string;
  readonly userId: string;
  readonly courseId: bigint;
  readonly status: EnrollmentStatus;
  readonly activatedAt: Date | null;
  readonly cancelledAt: Date | null;
  readonly refundedAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;

  constructor(props: EnrollmentProps) {
    this.id = props.id;
    this.userId = props.userId;
    this.courseId = props.courseId;
    this.status = props.status;
    this.activatedAt = props.activatedAt ?? null;
    this.cancelledAt = props.cancelledAt ?? null;
    this.refundedAt = props.refundedAt ?? null;
    this.createdAt = props.createdAt;
    this.updatedAt = props.updatedAt;
  }

  canActivate(): boolean {
    return this.status === EnrollmentStatus.PENDING;
  }

  canCancel(): boolean {
    return (
      this.status === EnrollmentStatus.ACTIVE ||
      this.status === EnrollmentStatus.PENDING
    );
  }

  canRefund(): boolean {
    return this.status === EnrollmentStatus.ACTIVE;
  }

  isActive(): boolean {
    return this.status === EnrollmentStatus.ACTIVE;
  }

  activate(): EnrollmentEntity {
    if (!this.canActivate()) {
      throw new InvalidEnrollmentTransitionException(
        this.id,
        this.status,
        EnrollmentStatus.ACTIVE,
      );
    }
    return new EnrollmentEntity({
      ...this.toProps(),
      status: EnrollmentStatus.ACTIVE,
      activatedAt: new Date(),
      cancelledAt: null,
      refundedAt: null,
      updatedAt: new Date(),
    });
  }

  cancel(): EnrollmentEntity {
    if (!this.canCancel()) {
      throw new InvalidEnrollmentTransitionException(
        this.id,
        this.status,
        EnrollmentStatus.CANCELLED,
      );
    }
    return new EnrollmentEntity({
      ...this.toProps(),
      status: EnrollmentStatus.CANCELLED,
      cancelledAt: new Date(),
      updatedAt: new Date(),
    });
  }

  refund(): EnrollmentEntity {
    if (!this.canRefund()) {
      throw new EnrollmentNotActiveException(this.id, this.status);
    }
    return new EnrollmentEntity({
      ...this.toProps(),
      status: EnrollmentStatus.REFUNDED,
      refundedAt: new Date(),
      updatedAt: new Date(),
    });
  }

  private toProps(): EnrollmentProps {
    return {
      id: this.id,
      userId: this.userId,
      courseId: this.courseId,
      status: this.status,
      activatedAt: this.activatedAt,
      cancelledAt: this.cancelledAt,
      refundedAt: this.refundedAt,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
    };
  }
}
