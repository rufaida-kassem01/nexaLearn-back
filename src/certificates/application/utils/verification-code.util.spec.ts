import { generateVerificationCode } from './verification-code.util';

describe('verification-code.util', () => {
  describe('generateVerificationCode', () => {
    it('returns a string of exactly 64 characters', () => {
      expect(generateVerificationCode()).toHaveLength(64);
    });

    it('returns only lowercase hexadecimal characters', () => {
      expect(generateVerificationCode()).toMatch(/^[0-9a-f]{64}$/);
    });

    it('returns a unique value across 100 consecutive calls', () => {
      const codes = new Set<string>();
      for (let i = 0; i < 100; i++) {
        codes.add(generateVerificationCode());
      }
      expect(codes.size).toBe(100);
    });

    it('uses crypto.randomBytes (not Math.random)', () => {
      // Spy on the node:crypto module the util imports.
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const crypto = require('node:crypto') as typeof import('node:crypto');
      const randomBytesSpy = jest.spyOn(crypto, 'randomBytes');
      const mathRandomSpy = jest.spyOn(Math, 'random');

      // Re-require the util through an isolated registry so the spy is in place
      // when the module binds its `randomBytes` import.
      jest.isolateModules(() => {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const { generateVerificationCode: gen } = require('./verification-code.util');
        gen();
      });

      expect(randomBytesSpy).toHaveBeenCalledWith(32);
      expect(mathRandomSpy).not.toHaveBeenCalled();

      randomBytesSpy.mockRestore();
      mathRandomSpy.mockRestore();
    });
  });
});
