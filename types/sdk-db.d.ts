// Type declarations for the platform-provided `sdk/db` module.
//
// The runtime is a SQLite query builder + schema DSL. These declarations focus on
// what makes completion useful in VS Code: table definitions infer row types, and
// query builders carry those types into `.all()` / `.get()` / `.returning()`.
//
// Keep in sync with docs/tgcloud-sdk.md. This file is a *script* (ambient module
// declaration), so do not add top-level imports/exports outside `declare module`.

declare module 'sdk/db' {
  // ---------------------------------------------------------------------------
  // SQL fragments
  // ---------------------------------------------------------------------------

  export interface SQL {
    readonly __brand: 'tgcloud.sql';
  }

  export function sql(
    strings: TemplateStringsArray,
    ...values: unknown[]
  ): SQL;

  export namespace sql {
    export function raw(text: string): SQL;
  }

  // ---------------------------------------------------------------------------
  // Columns and the schema DSL
  // ---------------------------------------------------------------------------

  export type ColumnMode =
    | 'boolean'
    | 'json'
    | 'timestamp'
    | 'timestamp_ms'
    | 'bytes';

  /**
   * A column reference. `V` is the JS value type, `NotNull` tracks `.notNull()`
   * (or a primary key) and `HasDefault` tracks whether inserts may omit it.
   */
  export interface Column<
    V = unknown,
    NotNull extends boolean = false,
    HasDefault extends boolean = false,
  > {
    readonly __value: V;
    readonly __notNull: NotNull;
    readonly __hasDefault: HasDefault;

    notNull(): Column<V, true, HasDefault>;
    unique(): this;
    primaryKey(opts: { autoIncrement: true }): Column<V, true, true>;
    primaryKey(opts?: { autoIncrement?: false }): Column<V, true, false>;
    default(value: V | SQL): Column<V, NotNull, true>;
    generatedAlwaysAs(
      expression: SQL,
      opts?: { mode?: 'virtual' | 'stored' },
    ): Column<V, NotNull, true>;
    constraint(ddl: string): this;
    deprecated(reason: string): this;
  }

  export function text(
    name: string | undefined,
    opts: { mode: 'json' },
  ): Column<unknown>;
  export function text(name?: string): Column<string>;

  export function integer(
    name: string | undefined,
    opts: { mode: 'boolean' },
  ): Column<boolean>;
  export function integer(
    name: string | undefined,
    opts: { mode: 'json' },
  ): Column<unknown>;
  export function integer(
    name: string | undefined,
    opts: { mode: 'timestamp' | 'timestamp_ms' },
  ): Column<Date>;
  export function integer(
    name: string | undefined,
    opts: { mode: 'bytes' },
  ): Column<Uint8Array>;
  export function integer(
    name: string | undefined,
    opts: { mode: ColumnMode },
  ): Column<number | boolean | Date | Uint8Array>;
  export function integer(name?: string): Column<number>;

  export function real(name?: string): Column<number>;
  export function numeric(name?: string): Column<number>;
  export function float(name?: string): Column<number>;
  export function blob(name?: string): Column<Uint8Array>;
  export function boolean(name?: string): Column<boolean>;
  export function json<T = unknown>(name?: string): Column<T>;

  export type Columns = Record<string, Column<any, any, any>>;

  export type ValueOf<C> = C extends Column<infer V, any, any> ? V : never;

  /** A row as returned by `select` — columns that aren't NOT NULL include `null`. */
  export type RowOf<T extends Columns> = {
    [K in keyof T]: T[K] extends Column<infer V, infer N, any>
      ? N extends true
        ? V
        : V | null
      : never;
  };

  export type RequiredInsertKeys<T extends Columns> = {
    [K in keyof T]: T[K] extends Column<any, true, false> ? K : never;
  }[keyof T];

  export type OptionalInsertKeys<T extends Columns> = Exclude<
    keyof T,
    RequiredInsertKeys<T>
  >;

  /** The shape accepted by `insert(...).values(...)`. */
  export type InsertRow<T extends Columns> = {
    [K in RequiredInsertKeys<T>]: ValueOf<T[K]>;
  } & {
    [K in OptionalInsertKeys<T>]?: ValueOf<T[K]>;
  };

  /** The shape returned for a `select({ ... })` projection. */
  export type ProjectionRow<P> = {
    [K in keyof P]: P[K] extends Column<infer V, any, any> ? V : unknown;
  };

  export interface TableMethods<T extends Columns> {
    readonly __columns: T;
    strict(): Table<T>;
    withoutRowid(): Table<T>;
    constraint(ddl: string, name?: string): Table<T>;
    deprecated(reason: string): Table<T>;
  }

  /**
   * A table object exposes its columns as properties (`todos.id`, `todos.text`)
   * plus the table-level modifiers.
   */
  export type Table<T extends Columns = Columns> = T & TableMethods<T>;

  export function table<T extends Columns>(
    name: string,
    columns: T,
    extra?: (columns: T) => Record<string, unknown>,
  ): Table<T>;

  // Indexes / constraints declared in the `table()` callback.
  export interface IndexBuilder {
    on(...columns: Array<Column<any, any, any> | SQL>): IndexBuilder;
    where(condition: SQL): IndexBuilder;
  }

  export function index(name: string): IndexBuilder;
  export function uniqueIndex(name: string): IndexBuilder;
  export function unique(name: string): {
    on(...columns: Array<Column<any, any, any> | SQL>): unknown;
  };
  export function primaryKey(opts: {
    columns: Array<Column<any, any, any> | SQL>;
  }): unknown;
  export function check(name: string, expression: SQL): unknown;
  /** Foreign keys are not supported — this throws at declaration time. */
  export function foreignKey(...args: unknown[]): never;

  // ---------------------------------------------------------------------------
  // Query builders
  // ---------------------------------------------------------------------------

  export interface RunResult {
    rowsAffected: number;
    lastInsertRowid: number;
    rows: unknown[];
  }

  export interface ReturningRows<TRow> extends PromiseLike<TRow[]> {
    run(): Promise<TRow[]>;
  }

  export interface SelectBuilder<TRow> extends PromiseLike<TRow[]> {
    where(...conditions: Array<SQL | undefined>): this;
    orderBy(...terms: Array<Column<any, any, any> | SQL | undefined>): this;
    limit(count: number): this;
    offset(count: number): this;
    groupBy(...columns: Array<Column<any, any, any> | SQL>): this;
    having(condition: SQL): this;
    distinct(): this;
    all(): Promise<TRow[]>;
    get(): Promise<TRow | null>;
    values(): Promise<unknown[][]>;
  }

  export function select(): {
    from<T extends Columns>(table: Table<T>): SelectBuilder<RowOf<T>>;
  };

  export function select<
    P extends Record<string, Column<any, any, any> | SQL>,
  >(projection: P): {
    from(table: Table<any>): SelectBuilder<ProjectionRow<P>>;
  };

  export interface InsertBuilder<T extends Columns>
    extends PromiseLike<RunResult> {
    values(value: InsertRow<T> | InsertRow<T>[]): this;
    onConflictDoNothing(opts?: {
      target?: Column<any, any, any> | Column<any, any, any>[];
    }): this;
    onConflictDoUpdate(opts: {
      target?: Column<any, any, any> | Column<any, any, any>[];
      set: Partial<InsertRow<T>>;
    }): this;
    returning(): ReturningRows<RowOf<T>>;
    returning<P extends Record<string, Column<any, any, any> | SQL>>(
      projection: P,
    ): ReturningRows<ProjectionRow<P>>;
    run(): Promise<RunResult>;
  }

  export interface UpdateBuilder<T extends Columns>
    extends PromiseLike<RunResult> {
    set(values: Partial<InsertRow<T>>): this;
    where(...conditions: Array<SQL | undefined>): this;
    returning(): ReturningRows<RowOf<T>>;
    returning<P extends Record<string, Column<any, any, any> | SQL>>(
      projection: P,
    ): ReturningRows<ProjectionRow<P>>;
    run(): Promise<RunResult>;
  }

  export interface DeleteBuilder<T extends Columns>
    extends PromiseLike<RunResult> {
    where(...conditions: Array<SQL | undefined>): this;
    returning(): ReturningRows<RowOf<T>>;
    returning<P extends Record<string, Column<any, any, any> | SQL>>(
      projection: P,
    ): ReturningRows<ProjectionRow<P>>;
    run(): Promise<RunResult>;
  }

  // ---------------------------------------------------------------------------
  // Operators
  // ---------------------------------------------------------------------------

  export type Comparable = Column<any, any, any> | SQL;

  export function eq(left: Comparable, right: unknown): SQL;
  export function ne(left: Comparable, right: unknown): SQL;
  export function gt(left: Comparable, right: unknown): SQL;
  export function gte(left: Comparable, right: unknown): SQL;
  export function lt(left: Comparable, right: unknown): SQL;
  export function lte(left: Comparable, right: unknown): SQL;
  export function like(left: Comparable, right: unknown): SQL;
  export function notLike(left: Comparable, right: unknown): SQL;
  export function isNull(column: Comparable): SQL;
  export function isNotNull(column: Comparable): SQL;
  export function and(...conditions: Array<SQL | undefined>): SQL;
  export function or(...conditions: Array<SQL | undefined>): SQL;
  export function not(condition: SQL): SQL;
  export function between(
    column: Comparable,
    min: unknown,
    max: unknown,
  ): SQL;
  export function notBetween(
    column: Comparable,
    min: unknown,
    max: unknown,
  ): SQL;
  export function inArray(column: Comparable, values: readonly unknown[]): SQL;
  export function notInArray(
    column: Comparable,
    values: readonly unknown[],
  ): SQL;
  export function count(column?: Comparable): SQL;
  export function sum(column: Comparable): SQL;
  export function avg(column: Comparable): SQL;
  export function min(column: Comparable): SQL;
  export function max(column: Comparable): SQL;
  export function asc(column: Comparable): SQL;
  export function desc(column: Comparable): SQL;

  // ---------------------------------------------------------------------------
  // The default export
  // ---------------------------------------------------------------------------

  export const db: {
    select: typeof select;
    insert<T extends Columns>(table: Table<T>): InsertBuilder<T>;
    update<T extends Columns>(table: Table<T>): UpdateBuilder<T>;
    delete<T extends Columns>(table: Table<T>): DeleteBuilder<T>;
    run(
      query: SQL | string,
      params?: Record<string, unknown>,
    ): Promise<RunResult>;
    all<T = unknown>(
      query: SQL | string,
      params?: Record<string, unknown>,
    ): Promise<T[]>;
    get<T = unknown>(
      query: SQL | string,
      params?: Record<string, unknown>,
    ): Promise<T | null>;
    values(
      query: SQL | string,
      params?: Record<string, unknown>,
    ): Promise<unknown[][]>;
    $count(table: Table<any>, where?: SQL): Promise<number>;
  };

  export default db;
}
