/**
 * The store's two interfaces. They are shaped like DynamoDB (DocStore) and S3 (BlobStore) so that phase 2 swaps the
 * local adapters (src/store/local.ts) for AWS ones without changing callers. Browser-safe: types and one error only.
 */

/** One stored item. pk + sk identify it; _v is its version, set by the store (1 on create, +1 on every put). */
export type Item = {pk: string; sk: string; _v: number; [attr: string]: unknown};
/** What a caller puts. Any _v in it is ignored: the store sets _v (use ifVersion to check it). */
export type ItemInput = {pk: string; sk: string; [attr: string]: unknown};

export type PutOptions = {
  /** Fail (ConditionFailed) if an item with this pk + sk already exists. */
  ifNotExists?: boolean;
  /** Fail (ConditionFailed) unless the stored item's _v is exactly this (0 = must not exist). Optimistic locking. */
  ifVersion?: number;
};
export type QueryOptions = {
  /** Only items whose sk starts with this (DynamoDB begins_with). */
  skPrefix?: string;
  /** At most this many items. */
  limit?: number;
  /** Newest first: descending sk (DynamoDB ScanIndexForward = false). */
  reverse?: boolean;
};
export type DeleteOptions = {ifVersion?: number};

/** A failed put/delete condition. Callers catch it to retry (re-read, re-apply) or to report a conflict. */
export class ConditionFailed extends Error {
  readonly code = 'ConditionFailed';
  constructor(readonly pk: string, readonly sk: string, readonly expected: string, readonly actual: number) {
    super(`condition failed on ${pk} / ${sk}: expected ${expected}, found version ${actual || 'none'}`);
  }
}
export const isConditionFailed = (e: unknown): e is ConditionFailed =>
  e instanceof ConditionFailed || (typeof e === 'object' && e !== null && (e as {code?: unknown}).code === 'ConditionFailed');

/** Items: like a DynamoDB table with a partition key (pk) and a sort key (sk). Sort order is by UTF-8 bytes of sk. */
export interface DocStore {
  /** Create or replace. Returns the stored item with its new _v. */
  put(item: ItemInput, opts?: PutOptions): Promise<Item>;
  get(pk: string, sk: string): Promise<Item | undefined>;
  /** Items of one partition, sorted by sk. */
  query(pk: string, opts?: QueryOptions): Promise<Item[]>;
  /** Returns true if an item was removed. */
  delete(pk: string, sk: string, opts?: DeleteOptions): Promise<boolean>;
}

export type BlobStat = {sha256: string; bytes: number};
/** Bytes, content-addressed by sha256: like an S3 bucket whose keys are hashes. A blob never changes once written. */
export interface BlobStore {
  /** Store bytes (a buffer or a stream). Idempotent: the same bytes give the same sha256 and are stored once. */
  put(data: Uint8Array | AsyncIterable<Uint8Array>): Promise<BlobStat>;
  /** The bytes, or undefined if there is no such blob. */
  get(sha256: string): Promise<Uint8Array | undefined>;
  has(sha256: string): Promise<boolean>;
  stat(sha256: string): Promise<BlobStat | undefined>;
}

/** Both stores, as callers get them (openLocalStore today, an AWS pair in phase 2). */
export type Stores = {docs: DocStore; blobs: BlobStore};

/** DynamoDB's item limit is 400 KB; anything bigger than this goes to the BlobStore and the item keeps its sha256. */
export const SPILL_BYTES = 350 * 1024;
export const SHA256 = /^[0-9a-f]{64}$/;
