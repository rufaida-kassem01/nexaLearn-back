import { InstructorApplication, InstructorApplicationStatus } from './instructor-application.entity';
import { InstructorApplicationInvalidTransitionException } from '../exceptions/instructor.exceptions';

const NOW = new Date('2026-06-01T12:00:00.000Z');

jest.useFakeTimers({ now: NOW });

function makePending() {
  return InstructorApplication.create({
    id: 'app-1',
    userId: 'user-1',
    submittedAt: NOW,
    createdAt: NOW,
    updatedAt: NOW,
  });
}

describe(InstructorApplication.name, () => {
  describe('approve', () => {
    it('transitions from PENDING to APPROVED', () => {
      const app = makePending();
      const approved = app.approve('admin-1');

      expect(approved.status).toBe(InstructorApplicationStatus.APPROVED);
      expect(approved.reviewedBy).toBe('admin-1');
      expect(approved.reviewedAt).toEqual(NOW);
      expect(approved.rejectionReason).toBeNull();
      expect(approved.id).toBe(app.id);
      expect(approved.userId).toBe(app.userId);
    });

    it('throws when called on already APPROVED application', () => {
      const app = makePending();
      const approved = app.approve('admin-1');

      expect(() => approved.approve('admin-2')).toThrow(
        InstructorApplicationInvalidTransitionException,
      );
      expect(() => approved.approve('admin-2')).toThrow(
        'Cannot transition from APPROVED to APPROVED',
      );
    });

    it('throws when called on REJECTED application', () => {
      const app = makePending();
      const rejected = app.reject('admin-1', 'Insufficient qualifications');

      expect(() => rejected.approve('admin-2')).toThrow(
        InstructorApplicationInvalidTransitionException,
      );
    });
  });

  describe('reject', () => {
    it('transitions from PENDING to REJECTED with reason', () => {
      const app = makePending();
      const rejected = app.reject('admin-1', 'Missing credentials');

      expect(rejected.status).toBe(InstructorApplicationStatus.REJECTED);
      expect(rejected.reviewedBy).toBe('admin-1');
      expect(rejected.rejectionReason).toBe('Missing credentials');
      expect(rejected.reviewedAt).toEqual(NOW);
      expect(rejected.id).toBe(app.id);
      expect(rejected.userId).toBe(app.userId);
    });

    it('throws when called on already APPROVED application', () => {
      const app = makePending();
      const approved = app.approve('admin-1');

      expect(() => approved.reject('admin-2', 'Too late')).toThrow(
        InstructorApplicationInvalidTransitionException,
      );
    });
  });

  describe('immutability after approval', () => {
    it('original application is unchanged after approve() call', () => {
      const app = makePending();
      app.approve('admin-1');

      expect(app.status).toBe(InstructorApplicationStatus.PENDING);
      expect(app.reviewedBy).toBeNull();
      expect(app.reviewedAt).toBeNull();
    });

    it('approved application fields cannot be mutated', () => {
      const app = makePending();
      const approved = app.approve('admin-1');

      expect(approved.status).toBe(InstructorApplicationStatus.APPROVED);
      expect(approved.reviewedBy).toBe('admin-1');
      expect(approved.reviewedAt).toEqual(NOW);

      expect(approved.id).toBe('app-1');
      expect(approved.userId).toBe('user-1');
    });
  });

  describe('static hydrate', () => {
    it('restores from stored state', () => {
      const hydrated = InstructorApplication.hydrate({
        id: 'app-2',
        userId: 'user-2',
        status: InstructorApplicationStatus.REJECTED,
        reviewedBy: 'admin-1',
        rejectionReason: 'No teaching experience',
        submittedAt: NOW,
        reviewedAt: NOW,
        createdAt: NOW,
        updatedAt: NOW,
      });

      expect(hydrated.id).toBe('app-2');
      expect(hydrated.userId).toBe('user-2');
      expect(hydrated.status).toBe(InstructorApplicationStatus.REJECTED);
      expect(hydrated.reviewedBy).toBe('admin-1');
      expect(hydrated.rejectionReason).toBe('No teaching experience');
      expect(hydrated.reviewedAt).toEqual(NOW);
    });
  });
});
