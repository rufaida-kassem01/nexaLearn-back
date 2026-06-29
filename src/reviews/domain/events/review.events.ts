import { randomUUID } from 'node:crypto';
import { ReviewFlagReason } from '../review-status';

abstract class BaseReviewEvent {
  id: string;
  occurredAt: Date;
  abstract eventName: string;
  entityId?: string;

  protected constructor(entityId?: string) {
    this.id = randomUUID();
    this.occurredAt = new Date();
    this.entityId = entityId;
  }
}

export class ReviewCreatedEvent extends BaseReviewEvent {
  eventName = 'reviews.review.created';

  constructor(
    public readonly props: {
      reviewId: string;
      userId: string;
      courseId: string;
      rating: number;
      title: string | null;
    },
  ) {
    super(props.reviewId);
  }
}

export class ReviewRatingChangedEvent extends BaseReviewEvent {
  eventName = 'reviews.review.rating_changed';

  constructor(
    public readonly props: {
      reviewId: string;
      courseId: string;
      oldRating: number;
      newRating: number;
    },
  ) {
    super(props.reviewId);
  }
}

export class ReviewRetractedEvent extends BaseReviewEvent {
  eventName = 'reviews.review.retracted';

  constructor(
    public readonly props: {
      reviewId: string;
      courseId: string;
    },
  ) {
    super(props.reviewId);
  }
}

export class ReviewFlaggedEvent extends BaseReviewEvent {
  eventName = 'reviews.review.flagged';

  constructor(
    public readonly props: {
      reviewId: string;
      courseId: string;
      authorUserId: string;
      rating: number;
      reason: ReviewFlagReason;
      reportedByUserId: string | null;
      snapshotTitle: string | null;
      snapshotBody: string | null;
      flaggedAt: string;
    },
  ) {
    super(props.reviewId);
  }
}

export type ReviewDomainEvent =
  | ReviewCreatedEvent
  | ReviewRatingChangedEvent
  | ReviewRetractedEvent
  | ReviewFlaggedEvent;
