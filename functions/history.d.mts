import type { Firestore, Transaction, FieldValue } from 'firebase-admin/firestore';
export function versioned<T>(
  db: Firestore,
  serverTimestamp: () => FieldValue,
  source: string,
  plan: (tx: Transaction, changes: Map<string, object | null>) => Promise<T>,
): Promise<T>;
