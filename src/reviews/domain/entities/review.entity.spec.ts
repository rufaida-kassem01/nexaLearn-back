import { ReviewFlagReason, ReviewStatus } from '../review-status';
import { InvalidRatingException } from '../exceptions/review.exceptions';
import {
  ReviewNotEditableException,
  ReviewNotOwnedException,
} from '../exceptions/review.exceptions';
import { ReviewEntity } from './review.entity';

const base = () =>
  ReviewEntity.create({
    userId: 'user-1',
    courseId: 101n,
    rating: 4,
    title: 'Great',
    body: 'Solid course',
  });

describe('ReviewEntity', () => {
  it('creates a PUBLISHED review and emits ReviewCreated', () => {
    const r = base();
    expect(r.status).toBe(ReviewStatus.PUBLISHED);
    expect(r.countsTowardRating()).toBe(true);
    const events = r.pullDomainEvents();
    expect(events.map((e) => e.eventName)).toEqual(['reviews.review.created']);
  });

  it.each([0, 6, 3.5, -1])('rejects invalid rating %p', (value) => {
    expect(() =>
      ReviewEntity.create({ userId: 'u', courseId: 1n, rating: value }),
    ).toThrow(InvalidRatingException);
  });

  it('emits ReviewRatingChanged only when the rating actually changes', () => {
    const r = base();
    r.pullDomainEvents();

    r.edit({ requesterId: 'user-1', title: 'Updated' });
    expect(r.pullDomainEvents()).toHaveLength(0);

    r.edit({ requesterId: 'user-1', rating: 2 });
    const events = r.pullDomainEvents();
    expect(events).toHaveLength(1);
    expect(events[0].eventName).toBe('reviews.review.rating_changed');
    expect((events[0] as any).props).toMatchObject({ oldRating: 4, newRating: 2 });
  });

  it('forbids editing by a non-owner', () => {
    const r = base();
    expect(() => r.edit({ requesterId: 'someone-else', rating: 1 })).toThrow(
      ReviewNotOwnedException,
    );
  });

  it('soft-deletes and emits ReviewRetracted when it was counting', () => {
    const r = base();
    r.pullDomainEvents();
    r.softDelete({ requesterId: 'user-1' });
    expect(r.isDeleted).toBe(true);
    expect(r.countsTowardRating()).toBe(false);
    expect(r.pullDomainEvents().map((e) => e.eventName)).toEqual([
      'reviews.review.retracted',
    ]);
  });

  it('is idempotent on repeated soft-delete (no second retract event)', () => {
    const r = base();
    r.pullDomainEvents();
    r.softDelete({ requesterId: 'user-1' });
    r.pullDomainEvents();
    r.softDelete({ requesterId: 'user-1' });
    expect(r.pullDomainEvents()).toHaveLength(0);
  });

  it('flags PUBLISHED → FLAGGED, still counts, emits ReviewFlagged', () => {
    const r = base();
    r.pullDomainEvents();
    r.flag({ reason: ReviewFlagReason.USER_REPORTED, reportedByUserId: 'user-2' });
    expect(r.status).toBe(ReviewStatus.FLAGGED);
    expect(r.countsTowardRating()).toBe(true);
    const events = r.pullDomainEvents();
    expect(events[0].eventName).toBe('reviews.review.flagged');
    expect((events[0] as any).props.reason).toBe(ReviewFlagReason.USER_REPORTED);
  });

  it('refuses to edit a hidden review', () => {
    const r = base();
    r.status = ReviewStatus.HIDDEN;
    expect(() => r.edit({ requesterId: 'user-1', rating: 1 })).toThrow(
      ReviewNotEditableException,
    );
  });
});
