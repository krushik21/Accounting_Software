import { HttpStatus, Injectable } from '@nestjs/common';
import { AccountsService } from '../accounts/accounts.service.js';
import type { Account } from '../accounts/accounts.service.js';
import type { RequestContext } from '../auth/auth.service.js';
import { assertBooksOpen } from '../common/books-lock.js';
import { selectedCompany } from '../common/company-context.js';
import { assertNotFuture } from '../common/date-order.js';
import { nextDocCode } from '../common/doc-number.js';
import { DryRun, type SaveOptions } from '../common/dry-run.js';
import { AppError, ErrorCode, type ErrorDetail } from '../common/error-codes.js';
import { Prisma, type JournalAction, type JournalEntry, type JournalLine } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { OutboxService } from '../sync/outbox.service.js';
import { SyncWorkerService } from '../sync/sync-worker.service.js';
import type {
  CancelJournalDto,
  CreateJournalDto,
  JournalFieldsDto,
  JournalListQuery,
  ReverseJournalDto,
  UpdateJournalDto,
} from './dto/journals.dto.js';
import { balanceOpening, checkLines, totals } from './journal-rules.js';

export const JOURNAL_ENTITY = 'JOURNAL_ENTRY';
export const JOURNAL_UPSERT = 'JOURNAL_UPSERT';

type Entry = JournalEntry & { lines: JournalLine[] };
type Tx = Prisma.TransactionClient;

const invalid = (message: string, details: ErrorDetail[] = []) =>
  new AppError(ErrorCode.VALIDATION_FAILED, message, HttpStatus.BAD_REQUEST, false, details);
const conflict = (message: string) => new AppError(ErrorCode.CONFLICT_STATE, message, HttpStatus.CONFLICT);
const notFound = () => new AppError(ErrorCode.NOT_FOUND, 'Journal entry not found', HttpStatus.NOT_FOUND);
const stale = () => conflict('Someone else changed this entry: open it again');

const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

/** What the audit trail keeps about an entry. */
const snapshot = (e: Entry) => ({
  postingDate: day(e.postingDate),
  kind: e.kind,
  narration: e.narration,
  referenceNo: e.referenceNo,
  referenceDate: day(e.referenceDate),
  status: e.status,
  cancelReason: e.cancelReason,
  lines: [...e.lines]
    .sort((a, b) => a.lineNo - b.lineNo)
    .map((l) => ({ account: l.accountName, debit: Number(l.debit), credit: Number(l.credit), note: l.note })),
});

const WITH_LINES = { lines: { orderBy: { lineNo: 'asc' as const } } };

@Injectable()
export class JournalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accounts: AccountsService,
    private readonly outbox: OutboxService,
    private readonly worker: SyncWorkerService,
  ) {}

  async list(q: JournalListQuery) {
    const page = q.page ?? 1;
    const pageSize = q.pageSize ?? 20;
    const search = q.search?.trim();
    const like = { contains: search, mode: 'insensitive' as const };
    const where: Prisma.JournalEntryWhereInput = {
      status: q.status ?? { not: 'DELETED' },
      ...(q.kind ? { kind: q.kind } : {}),
      ...(q.from || q.to
        ? { postingDate: { ...(q.from ? { gte: new Date(q.from) } : {}), ...(q.to ? { lte: new Date(q.to) } : {}) } }
        : {}),
      ...(q.account ? { lines: { some: { accountName: q.account } } } : {}),
      ...(search ? { OR: [{ code: like }, { narration: like }] } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.journalEntry.findMany({
        where,
        orderBy: [{ postingDate: 'desc' }, { createdAt: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.journalEntry.count({ where }),
    ]);
    return {
      docs: rows.map((e) => ({
        id: e.id,
        code: e.code,
        postingDate: day(e.postingDate),
        kind: e.kind,
        narration: e.narration,
        total: Number(e.total),
        status: e.status,
        version: e.version,
        syncStatus: e.syncStatus,
        syncError: e.syncError,
      })),
      total,
      page,
      pageSize,
    };
  }

  async get(id: string) {
    const entry = await this.prisma.journalEntry.findFirst({
      where: { id, status: { not: 'DELETED' } },
      include: {
        ...WITH_LINES,
        reversalOf: { select: { id: true, code: true } },
        reversals: { where: { status: { notIn: ['CANCELLED', 'DELETED'] } }, select: { id: true, code: true } },
        changes: { orderBy: { changedAt: 'asc' } },
      },
    });
    if (!entry) throw notFound();
    const users = await this.prisma.user.findMany({
      where: { id: { in: entry.changes.map((c) => c.changedById).filter((u): u is string => !!u) } },
      select: { id: true, fullName: true },
    });
    const names = new Map(users.map((u) => [u.id, u.fullName]));
    return {
      id: entry.id,
      code: entry.code,
      ...snapshot(entry),
      total: Number(entry.total),
      version: entry.version,
      syncStatus: entry.syncStatus,
      syncError: entry.syncError,
      erpName: entry.erpName,
      reversalOf: entry.reversalOf,
      reversedBy: entry.reversals[0] ?? null,
      history: entry.changes.map((c) => ({
        action: c.action,
        by: names.get(c.changedById ?? '') ?? null,
        at: c.changedAt.toISOString(),
      })),
    };
  }

  /** Saves a draft. The same clientRequestId sent again (a double click) returns the first one. */
  async create(
    actorId: string,
    dto: CreateJournalDto,
    ctx: RequestContext,
    /** `accounts` saves reading the chart again for every entry of an import. */
    opts: SaveOptions & { accounts?: Account[] } = {},
  ) {
    const co = await this.company();
    const again = () =>
      this.prisma.journalEntry.findFirst({ where: { clientRequestId: dto.clientRequestId } });
    const first = await again();
    if (first) return { id: first.id, code: first.code, version: first.version };
    const lines = await this.checked(dto, ctx, opts.accounts);
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.checkDate(tx, co.id, dto.postingDate);
        const entry = await this.insert(tx, co.id, actorId, dto, lines, { clientRequestId: dto.clientRequestId });
        await this.record(tx, entry, 'CREATE', actorId);
        if (opts.dryRun) throw new DryRun();
        return { id: entry.id, code: entry.code, version: entry.version };
      });
    } catch (e) {
      // two identical requests at the same moment: the other one won
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        const won = await again();
        if (won) return { id: won.id, code: won.code, version: won.version };
      }
      throw e;
    }
  }

  async update(actorId: string, id: string, dto: UpdateJournalDto, ctx: RequestContext) {
    const co = await this.company();
    await this.draft(id, dto.version);
    const lines = await this.checked(dto, ctx);
    return this.prisma.$transaction(async (tx) => {
      await this.checkDate(tx, co.id, dto.postingDate);
      const before = await this.load(tx, id);
      await this.claim(tx, id, dto.version, 'DRAFT', {
        ...this.fields(dto),
        total: totals(lines).debit,
      });
      await tx.journalLine.deleteMany({ where: { journalEntryId: id } });
      await tx.journalLine.createMany({
        data: lines.map((l) => ({ ...l, companyId: co.id, journalEntryId: id })),
      });
      const after = await this.load(tx, id);
      await this.record(tx, after, 'EDIT', actorId, before);
      return { id, code: after.code, version: after.version };
    });
  }

  async remove(actorId: string, id: string, version: number) {
    await this.draft(id, version);
    await this.prisma.$transaction(async (tx) => {
      const before = await this.load(tx, id);
      await this.claim(tx, id, version, 'DRAFT', { status: 'DELETED' });
      await this.record(tx, await this.load(tx, id), 'DELETE', actorId, before);
    });
  }

  async submit(actorId: string, id: string, version: number, ctx: RequestContext) {
    const co = await this.company();
    const draft = await this.draft(id, version);
    // accounts may have been disabled or grouped since the draft was saved
    const lines = await this.checked(
      {
        kind: draft.kind,
        lines: draft.lines.map((l) => ({ account: l.accountName, debit: Number(l.debit), credit: Number(l.credit) })),
      },
      ctx,
    );
    const sum = totals(lines);
    if (!sum.balanced)
      throw invalid(`Debit (${sum.debit.toFixed(2)}) and credit (${sum.credit.toFixed(2)}) must be equal`);
    await this.prisma.$transaction(async (tx) => {
      await this.checkDate(tx, co.id, day(draft.postingDate)!);
      const before = await this.load(tx, id);
      if (draft.reversalOfId) {
        const original = await this.load(tx, draft.reversalOfId);
        if (original.status !== 'SUBMITTED')
          throw conflict(`${original.code} is no longer posted, so there is nothing to reverse`);
      }
      await this.claim(tx, id, version, 'DRAFT', {
        status: 'SUBMITTED',
        syncStatus: 'PENDING',
        syncError: null,
        submittedAt: new Date(),
        submittedById: actorId,
      });
      await this.record(tx, await this.load(tx, id), 'SUBMIT', actorId, before);
      await this.enqueue(tx, co.id, id, actorId, ctx);
    });
    this.worker.nudge();
    return { id, code: draft.code, version: version + 1 };
  }

  async cancel(actorId: string, id: string, dto: CancelJournalDto, ctx: RequestContext) {
    const co = await this.company();
    const code = await this.prisma.$transaction(async (tx) => {
      const before = await this.load(tx, id);
      if (before.status !== 'SUBMITTED') throw conflict('Only a posted entry can be cancelled');
      if (before.version !== dto.version) throw stale();
      if (before.syncStatus !== 'SUCCESS' && before.syncStatus !== 'FAILED')
        throw conflict('It is still syncing: try again when that finishes');
      const reversal = await tx.journalEntry.findFirst({
        where: { reversalOfId: id, status: { notIn: ['CANCELLED', 'DELETED'] } },
      });
      if (reversal) throw conflict(`It is reversed by ${reversal.code}: remove that first`);
      await assertBooksOpen(tx, co.id, before.postingDate, 'Journal entry');
      await this.claim(tx, id, dto.version, 'SUBMITTED', {
        status: 'CANCELLED',
        syncStatus: 'PENDING',
        syncError: null,
        cancelReason: dto.reason,
        cancelledAt: new Date(),
        cancelledById: actorId,
      });
      await this.record(tx, await this.load(tx, id), 'CANCEL', actorId, before);
      await this.enqueue(tx, co.id, id, actorId, ctx);
      return before.code;
    });
    this.worker.nudge();
    return { id, code, version: dto.version + 1 };
  }

  /** A new draft with the sides swapped, linked to the posted entry it undoes. */
  async reverse(actorId: string, id: string, dto: ReverseJournalDto) {
    const co = await this.company();
    return this.prisma.$transaction(async (tx) => {
      const first = await tx.journalEntry.findFirst({ where: { clientRequestId: dto.clientRequestId } });
      if (first) return { id: first.id, code: first.code, version: first.version };
      const original = await this.load(tx, id);
      if (original.status !== 'SUBMITTED' || original.syncStatus !== 'SUCCESS')
        throw conflict('Only a posted, synced entry can be reversed');
      if (original.reversalOfId) throw conflict('A reversal cannot be reversed: cancel it instead');
      const has = await tx.journalEntry.findFirst({
        where: { reversalOfId: id, status: { notIn: ['CANCELLED', 'DELETED'] } },
      });
      if (has) throw conflict(`It is already reversed by ${has.code}`);
      await this.checkDate(tx, co.id, dto.date);
      const lines = original.lines.map((l) => ({
        lineNo: l.lineNo,
        accountName: l.accountName,
        accountType: l.accountType,
        rootType: l.rootType,
        debit: Number(l.credit),
        credit: Number(l.debit),
        note: l.note,
      }));
      const entry = await this.insert(
        tx,
        co.id,
        actorId,
        {
          postingDate: dto.date,
          kind: original.kind,
          narration: `Reversal of ${original.code}: ${original.narration}`.slice(0, 500),
          lines: [],
        },
        lines,
        { clientRequestId: dto.clientRequestId, reversalOfId: id },
      );
      await this.record(tx, entry, 'REVERSE', actorId);
      return { id: entry.id, code: entry.code, version: entry.version };
    });
  }

  async retry(actorId: string, id: string) {
    await this.prisma.$transaction(async (tx) => {
      const entry = await this.load(tx, id);
      const retried = await tx.syncJob.updateMany({
        where: { entityType: JOURNAL_ENTITY, entityId: id, status: 'FAILED' },
        data: { status: 'PENDING', attempts: 0, nextAttemptAt: new Date() },
      });
      if (!retried.count) throw conflict('Nothing to retry: no failed sync for this entry');
      await tx.journalEntry.update({ where: { id }, data: { syncStatus: 'PENDING', syncError: null } });
      await this.record(tx, entry, 'SYNC_RETRY', actorId);
    });
    this.worker.nudge();
    return { id };
  }

  private async checked(
    dto: Pick<JournalFieldsDto, 'kind' | 'lines'>,
    ctx: RequestContext,
    known?: Account[],
  ) {
    const accounts = known ?? (await this.accounts.list(ctx.correlationId ?? 'journals')).accounts;
    const given = dto.kind === 'OPENING' ? balanceOpening(dto.lines, accounts) : dto.lines;
    const { problems, lines } = checkLines(dto.kind, given, accounts);
    if (problems.length) throw invalid(problems.map((p) => p.issue).join('; '), problems);
    if (lines.length < 2) throw invalid('An entry needs at least two lines');
    return lines;
  }

  private fields(dto: JournalFieldsDto) {
    if (dto.referenceDate && !dto.referenceNo?.trim())
      throw invalid('Give the reference number that goes with the reference date');
    return {
      postingDate: new Date(dto.postingDate),
      kind: dto.kind,
      narration: dto.narration,
      referenceNo: dto.referenceNo?.trim() || null,
      referenceDate: dto.referenceDate ? new Date(dto.referenceDate) : null,
    };
  }

  private async checkDate(tx: Tx, companyId: string, date: string) {
    assertNotFuture(date, 'Journal entry');
    await assertBooksOpen(tx, companyId, date, 'Journal entry');
  }

  private async insert(
    tx: Tx,
    companyId: string,
    actorId: string,
    dto: JournalFieldsDto,
    lines: Awaited<ReturnType<JournalsService['checked']>>,
    link: { clientRequestId: string; reversalOfId?: string },
  ): Promise<Entry> {
    const entry = await tx.journalEntry.create({
      data: {
        ...this.fields(dto),
        ...link,
        companyId,
        code: await nextDocCode(tx, companyId, 'JV'),
        total: totals(lines).debit,
        createdById: actorId,
      },
    });
    await tx.journalLine.createMany({
      data: lines.map((l) => ({ ...l, companyId, journalEntryId: entry.id })),
    });
    return this.load(tx, entry.id);
  }

  private async load(tx: Tx, id: string): Promise<Entry> {
    const entry = await tx.journalEntry.findFirst({
      where: { id, status: { not: 'DELETED' } },
      include: WITH_LINES,
    });
    // a just deleted draft is still needed for its audit row
    const found = entry ?? (await tx.journalEntry.findFirst({ where: { id }, include: WITH_LINES }));
    if (!found) throw notFound();
    return found;
  }

  private async draft(id: string, version: number): Promise<Entry> {
    const entry = await this.prisma.journalEntry.findFirst({ where: { id }, include: WITH_LINES });
    if (!entry || entry.status === 'DELETED') throw notFound();
    if (entry.status !== 'DRAFT') throw conflict('Only a draft can be changed');
    if (entry.version !== version) throw stale();
    return entry;
  }

  /** Changes the entry only if nobody else did since the caller read it. */
  private async claim(
    tx: Tx,
    id: string,
    version: number,
    status: 'DRAFT' | 'SUBMITTED',
    data: Prisma.JournalEntryUncheckedUpdateManyInput,
  ) {
    const { count } = await tx.journalEntry.updateMany({
      where: { id, version, status },
      data: { ...data, version: { increment: 1 } },
    });
    if (!count) throw stale();
  }

  private async record(tx: Tx, entry: Entry, action: JournalAction, actorId: string, before?: Entry) {
    await tx.journalChange.create({
      data: {
        companyId: entry.companyId,
        journalEntryId: entry.id,
        action,
        changedById: actorId,
        ...(before ? { before: snapshot(before) } : {}),
        after: snapshot(entry),
      },
    });
  }

  private enqueue(tx: Tx, companyId: string, id: string, actorId: string, ctx: RequestContext) {
    return this.outbox.enqueue(tx, {
      tenantId: companyId,
      entityType: JOURNAL_ENTITY,
      entityId: id,
      operation: JOURNAL_UPSERT,
      payload: {},
      createdById: actorId,
      correlationId: ctx.correlationId,
      // the whole entry is sent, so a failed older send is replaced, not waited behind
      coalesce: true,
    });
  }

  private async company() {
    const company = await selectedCompany(this.prisma);
    if (!company?.accountingReadyAt) throw conflict('This company is not set up in accounting yet.');
    return company;
  }
}
