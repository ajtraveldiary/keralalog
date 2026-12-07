/**
 * The ministers table: who held which department when, each portfolio with
 * the official source it was taken from (cabinet notification, reshuffle
 * order). Adding or ending a portfolio re-fills "minister in charge" on every
 * entry, and is written to the audit log.
 */
import { reassignAllMinistersStatement } from "@/lib/server/minister.server";

export interface NewMinister {
  nameEn: string;
  nameMl: string | null;
  government: string;
}

export interface NewPortfolio {
  ministerId: number;
  departmentId: number;
  startDate: string;
  endDate: string | null;
  sourceUrl: string;
}

export interface PortfolioRow {
  id: number;
  ministerId: number;
  ministerName: string;
  government: string;
  departmentId: number;
  departmentName: string;
  startDate: string;
  endDate: string | null;
  sourceUrl: string;
}

export interface MinisterRow {
  id: number;
  nameEn: string;
  nameMl: string | null;
  government: string;
}

function audit(db: D1Database, actor: string, action: string, entity: string, after: unknown, before: unknown = null) {
  return db
    .prepare(`INSERT INTO audit_log (actor, action, entity, entity_id, before, after) VALUES (?, ?, ?, last_insert_rowid(), ?, ?)`)
    .bind(actor, action, entity, before === null ? null : JSON.stringify(before), JSON.stringify(after));
}

export async function addMinister(db: D1Database, minister: NewMinister, actor: string): Promise<number> {
  const [inserted] = await db.batch<{ id: number }>([
    db
      .prepare(`INSERT INTO ministers (name_en, name_ml, government) VALUES (?, ?, ?) RETURNING id`)
      .bind(minister.nameEn, minister.nameMl, minister.government),
    audit(db, actor, "create", "minister", minister),
  ]);
  return inserted.results[0].id;
}

export async function addPortfolio(db: D1Database, portfolio: NewPortfolio, actor: string): Promise<void> {
  await db.batch([
    db
      .prepare(
        `INSERT INTO minister_portfolios (minister_id, department_id, start_date, end_date, source_url)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .bind(portfolio.ministerId, portfolio.departmentId, portfolio.startDate, portfolio.endDate, portfolio.sourceUrl),
    audit(db, actor, "create", "minister_portfolio", portfolio),
    reassignAllMinistersStatement(db),
  ]);
}

/** Sets the last day of a portfolio (after a reshuffle or a change of government). */
export async function endPortfolio(db: D1Database, portfolioId: number, endDate: string, actor: string): Promise<void> {
  const before = await db
    .prepare(`SELECT end_date FROM minister_portfolios WHERE id = ?`)
    .bind(portfolioId)
    .first<{ end_date: string | null }>();
  if (!before) throw new Error("Portfolio not found.");

  await db.batch([
    db.prepare(`UPDATE minister_portfolios SET end_date = ? WHERE id = ?`).bind(endDate, portfolioId),
    db
      .prepare(
        `INSERT INTO audit_log (actor, action, entity, entity_id, before, after) VALUES (?, 'update', 'minister_portfolio', ?, ?, ?)`,
      )
      .bind(actor, portfolioId, JSON.stringify({ endDate: before.end_date }), JSON.stringify({ endDate })),
    reassignAllMinistersStatement(db),
  ]);
}

export async function listMinisters(db: D1Database): Promise<{ ministers: MinisterRow[]; portfolios: PortfolioRow[] }> {
  const [ministers, portfolios] = await db.batch([
    db.prepare(`SELECT id, name_en AS nameEn, name_ml AS nameMl, government FROM ministers ORDER BY government DESC, name_en`),
    db.prepare(
      `SELECT mp.id, mp.minister_id AS ministerId, m.name_en AS ministerName, m.government,
              mp.department_id AS departmentId, d.name_en AS departmentName,
              mp.start_date AS startDate, mp.end_date AS endDate, mp.source_url AS sourceUrl
       FROM minister_portfolios mp
       JOIN ministers m ON m.id = mp.minister_id
       JOIN departments d ON d.id = mp.department_id
       ORDER BY d.sort_order, mp.start_date DESC`,
    ),
  ]);
  return {
    ministers: ministers.results as MinisterRow[],
    portfolios: portfolios.results as PortfolioRow[],
  };
}
