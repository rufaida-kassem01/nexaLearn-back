import { ReviewFlagReason, ReviewStatus } from '../review-status';
import { Rating } from '../value-objects/rating.vo';
import {
  ReviewNotEditableException,
  ReviewNotOwnedException,
} from '../exceptions/review.exceptions';
import {
  ReviewCreatedEvent,
  ReviewDomainEvent,
  ReviewFlaggedEvent,
  ReviewRatingChangedEvent,
  ReviewRetractedEvent,
} from '../events/review.events';

export interface ReviewProps {
  id: string | null;
  userId: string;
  courseId: bigint;
  rating: number;
  title: string | null;
  body: string | null;
  status: ReviewStatus;
  isDeleted: boolean;
  editedAt: Date | null;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

export class ReviewEntity {
  id: string | null;
  readonly userId: string;
  readonly courseId: bigint;
  private ratingVo: Rating;
  title: string | null;
  body: string | null;
  status: ReviewStatus;
  isDeleted: boolean;
  editedAt: Date | null;
  version: number;
  readonly createdAt: Date;
  updatedAt: Date;
  private readonly domainEvents: ReviewDomainEvent[] = [];

  constructor(props: ReviewProps) {
    this.id = props.id;
    this.userId = props.userId;
    this.courseId = props.courseId;
    this.ratingVo = Rating.of(props.rating);
    this.title = props.title;
    this.body = props.body;
    this.status = props.status;
    this.isDeleted = props.isDeleted;
    this.editedAt = props.editedAt;
    this.version = props.version;
    this.createdAt = props.createdAt;
    this.updatedAt = props.updatedAt;
  }

  get rating(): number {
    return this.ratingVo.toNumber();
  }

  static create(input: {
    userId: string;
    courseId: bigint;
    rating: number;
    title?: string | null;
    body?: string | null;
    now?: Date;
  }): ReviewEntity {
    const now = input.now ?? new Date();
    const review = new ReviewEntity({
      id: null,
      userId: input.userId,
      courseId: input.courseId,
      rating: input.rating,
      title: input.title ?? null,
      body: input.body ?? null,
      status: ReviewStatus.PUBLISHED,
      isDeleted: false,
      editedAt: null,
      version: 0,
      createdAt: now,
      updatedAt: now,
    });
    // entityId is filled in by the repository once the id is assigned.
    review.addEvent(
      new ReviewCreatedEvent({
        reviewId: '',
        userId: input.userId,
        courseId: input.courseId.toString(),
        rating: review.rating,
        title: review.title,
      }),
    );
    return review;
  }

  /** PUBLISHED & FLAGGED reviews count toward ratingAvg; HIDDEN and soft-deleted do not. */
  countsTowardRating(): boolean {
    if (this.isDeleted) return false;
    return this.status === ReviewStatus.PUBLISHED || this.status === ReviewStatus.FLAGGED;
  }

  edit(input: {
    requesterId: string;
    rating?: number;
    title?: string | null;
    body?: string | null;
    now?: Date;
  }): void {
    this.assertOwnedBy(input.requesterId);
    this.assertEditable();
    const now = input.now ?? new Date();

    if (input.rating != null) {
      const next = Rating.of(input.rating);
      if (!next.equals(this.ratingVo)) {
        const old = this.ratingVo.toNumber();
        this.ratingVo = next;
        this.addEvent(
          new ReviewRatingChangedEvent({
            reviewId: this.id ?? '',
            courseId: this.courseId.toString(),
            oldRating: old,
            newRating: next.toNumber(),
          }),
        );
      }
    }
    if (input.title !== undefined) this.title = input.title;
    if (input.body !== undefined) this.body = input.body;

    this.editedAt = now;
    this.updatedAt = now;
  }

  /**
   * Re-open a previously author-deleted review (a fresh submission for the same
   * user+course). HIDDEN reviews stay moderated and cannot be reopened this way.
   * Emits ReviewCreated so the rating projection re-includes it.
   */
  reopen(input: { requesterId: string; now?: Date }): void {
    this.assertOwnedBy(input.requesterId);
    if (this.status === ReviewStatus.HIDDEN) {
      throw new ReviewNotEditableException(this.id ?? '', ReviewStatus.HIDDEN);
    }
    if (!this.isDeleted) return;
    this.isDeleted = false;
    this.status = ReviewStatus.PUBLISHED;
    this.updatedAt = input.now ?? new Date();
    this.addEvent(
      new ReviewCreatedEvent({
        reviewId: this.id ?? '',
        userId: this.userId,
        courseId: this.courseId.toString(),
        rating: this.rating,
        title: this.title,
      }),
    );
  }

  /** Author soft-delete: row is retained, excluded from rating, recompute triggered. */
  softDelete(input: { requesterId: string; now?: Date }): void {
    this.assertOwnedBy(input.requesterId);
    if (this.isDeleted) return; // idempotent
    const wasCounting = this.countsTowardRating();
    this.isDeleted = true;
    this.updatedAt = input.now ?? new Date();
    if (wasCounting) {
      this.addEvent(
        new ReviewRetractedEvent({
          reviewId: this.id ?? '',
          courseId: this.courseId.toString(),
        }),
      );
    }
  }

  /** Transition PUBLISHED → FLAGGED. Still counts toward rating until moderation rules. */
  flag(input: {
    reason: ReviewFlagReason;
    reportedByUserId: string | null;
    now?: Date;
  }): void {
    if (this.isDeleted) {
      throw new ReviewNotEditableException(this.id ?? '', 'DELETED');
    }
    const now = input.now ?? new Date();
    if (this.status === ReviewStatus.PUBLISHED) {
      this.status = ReviewStatus.FLAGGED;
      this.updatedAt = now;
    }
    // Re-flagging an already-flagged review still records the report (idempotent status).
    this.addEvent(
      new ReviewFlaggedEvent({
        reviewId: this.id ?? '',
        courseId: this.courseId.toString(),
        authorUserId: this.userId,
        rating: this.rating,
        reason: input.reason,
        reportedByUserId: input.reportedByUserId,
        snapshotTitle: this.title,
        snapshotBody: this.body,
        flaggedAt: now.toISOString(),
      }),
    );
  }

  private assertOwnedBy(requesterId: string): void {
    if (this.userId !== requesterId) {
      throw new ReviewNotOwnedException(this.id ?? '');
    }
  }

  private assertEditable(): void {
    if (this.isDeleted || this.status === ReviewStatus.HIDDEN) {
      throw new ReviewNotEditableException(
        this.id ?? '',
        this.isDeleted ? 'DELETED' : this.status,
      );
    }
  }

  private addEvent(event: ReviewDomainEvent): void {
    this.domainEvents.push(event);
  }

  pullDomainEvents(): ReviewDomainEvent[] {
    const events = [...this.domainEvents];
    this.domainEvents.length = 0;
    return events;
  }
}
