import { InvalidRatingException } from '../exceptions/review.exceptions';

const MIN_RATING = 1;
const MAX_RATING = 5;

/**
 * Rating value object: an integer in [1, 5]. Validation lives here so the
 * invariant is enforced once, regardless of which use-case constructs a review.
 */
export class Rating {
  private constructor(public readonly value: number) {}

  static of(value: number): Rating {
    if (!Number.isInteger(value) || value < MIN_RATING || value > MAX_RATING) {
      throw new InvalidRatingException(value);
    }
    return new Rating(value);
  }

  equals(other: Rating): boolean {
    return this.value === other.value;
  }

  toNumber(): number {
    return this.value;
  }
}
