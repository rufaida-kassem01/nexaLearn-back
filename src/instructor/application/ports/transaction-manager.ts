export abstract class TransactionManager {
  abstract execute<T>(fn: (tx: any) => Promise<T>): Promise<T>;
}

export const TRANSACTION_MANAGER = Symbol('TRANSACTION_MANAGER');
