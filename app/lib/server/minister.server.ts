/**
 * "Minister in charge of the department": filled by the Worker from
 * `minister_portfolios` by department and incident date (project plan,
 * Responsibility). Never taken from a person's or a model's input.
 *
 * When two portfolios overlap on a date (a reshuffle day), the later-starting
 * one wins.
 */

/** SQL that sets `minister_id` on every department row of one incident. */
export const ASSIGN_MINISTERS_SQL = `
  UPDATE incident_departments
  SET minister_id = (
    SELECT mp.minister_id
    FROM minister_portfolios mp, incidents i
    WHERE i.id = incident_departments.incident_id
      AND mp.department_id = incident_departments.department_id
      AND i.incident_date IS NOT NULL
      AND mp.start_date <= i.incident_date
      AND (mp.end_date IS NULL OR mp.end_date >= i.incident_date)
    ORDER BY mp.start_date DESC, mp.id DESC
    LIMIT 1
  )`;

export function assignMinistersStatement(db: D1Database, incidentId: number | "last"): D1PreparedStatement {
  // "last": the incident created earlier in the same batch (see entries.server.ts).
  return incidentId === "last"
    ? db.prepare(`${ASSIGN_MINISTERS_SQL} WHERE incident_id = (SELECT max(id) FROM incidents)`)
    : db.prepare(`${ASSIGN_MINISTERS_SQL} WHERE incident_id = ?`).bind(incidentId);
}

/** Re-fills every entry, after a portfolio is added or changed. */
export function reassignAllMinistersStatement(db: D1Database): D1PreparedStatement {
  return db.prepare(ASSIGN_MINISTERS_SQL);
}

export interface MinisterInCharge {
  ministerId: number;
  name: string;
}

/** The minister holding a department on a date, or null if none is recorded. */
export async function findMinisterInCharge(
  db: D1Database,
  departmentId: number,
  date: string,
): Promise<MinisterInCharge | null> {
  const row = await db
    .prepare(
      `SELECT m.id AS ministerId, m.name_en AS name
       FROM minister_portfolios mp JOIN ministers m ON m.id = mp.minister_id
       WHERE mp.department_id = ?1
         AND mp.start_date <= ?2
         AND (mp.end_date IS NULL OR mp.end_date >= ?2)
       ORDER BY mp.start_date DESC, mp.id DESC
       LIMIT 1`,
    )
    .bind(departmentId, date)
    .first<MinisterInCharge>();
  return row ?? null;
}
