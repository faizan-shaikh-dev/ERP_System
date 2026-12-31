import { db } from '../db.js';
import { escapeLike } from '../lib/validation.js';

const RUN_SELECT = `
  dr.id, dr.run_number, dr.distributor_id, d.name AS distributor_name,
  dr.delivery_date, dr.van_number_snapshot, dr.status, dr.notes,
  dr.created_by, dr.created_at, dr.updated_at
`;

const STOP_SELECT = `
  ds.id, ds.delivery_run_id, ds.customer_id, c.account_number AS customer_account_number,
  ds.invoice_id, i.bill_number AS invoice_bill_number,
  ds.stop_number, ds.customer_name_snapshot, ds.address_snapshot, ds.contact_snapshot,
  ds.delivered_quantity, ds.milk_quantity, ds.empty_cans_returned, ds.cash_collected_paise,
  ds.status, ds.signature_object_key, ds.notes
`;

export function mapDeliveryStopRow(row) {
  return {
    id: String(row.id),
    deliveryRunId: String(row.delivery_run_id),
    customerId: String(row.customer_id),
    customerAccountNumber: row.customer_account_number,
    invoiceId: row.invoice_id === null ? null : String(row.invoice_id),
    invoiceBillNumber: row.invoice_bill_number ?? null,
    stopNumber: Number(row.stop_number),
    customerNameSnapshot: row.customer_name_snapshot,
    addressSnapshot: row.address_snapshot,
    contactSnapshot: row.contact_snapshot,
    deliveredQuantity: Number(row.delivered_quantity),
    milkQuantity: Number(row.milk_quantity),
    emptyCansReturned: Number(row.empty_cans_returned),
    cashCollectedPaise: Number(row.cash_collected_paise),
    status: row.status,
    signatureObjectKey: row.signature_object_key,
    notes: row.notes,
  };
}

export function mapDeliveryRunRow(row, stops) {
  const mapped = {
    id: String(row.id),
    runNumber: row.run_number,
    distributorId: String(row.distributor_id),
    distributorName: row.distributor_name,
    deliveryDate: row.delivery_date,
    vanNumberSnapshot: row.van_number_snapshot,
    status: row.status,
    notes: row.notes,
    createdBy: row.created_by === null ? null : String(row.created_by),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
  if (row.stop_count !== undefined) {
    mapped.stopCount = Number(row.stop_count);
  }
  if (stops !== undefined) {
    mapped.stops = stops;
  }
  return mapped;
}

export const deliveryModel = {
  async listRuns({ search, distributorId, status, fromDate, toDate, limit, offset }, executor = db) {
    const conditions = [];
    const params = [];

    if (distributorId) {
      conditions.push('dr.distributor_id = ?');
      params.push(distributorId);
    }
    if (status) {
      conditions.push('dr.status = ?');
      params.push(status);
    }
    if (fromDate) {
      conditions.push('dr.delivery_date >= ?');
      params.push(fromDate);
    }
    if (toDate) {
      conditions.push('dr.delivery_date <= ?');
      params.push(toDate);
    }
    if (search) {
      const pattern = `%${escapeLike(search)}%`;
      conditions.push(
        '(dr.run_number LIKE ? ESCAPE \'\\\\\' OR d.name LIKE ? ESCAPE \'\\\\\' OR dr.van_number_snapshot LIKE ? ESCAPE \'\\\\\')',
      );
      params.push(pattern, pattern, pattern);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const [[countRow]] = await executor.query(
      `SELECT COUNT(*) AS total
       FROM delivery_runs dr
       JOIN distributors d ON d.id = dr.distributor_id
       ${whereClause}`,
      params,
    );
    const [rows] = await executor.query(
      `SELECT ${RUN_SELECT},
              (SELECT COUNT(*) FROM delivery_stops ds WHERE ds.delivery_run_id = dr.id) AS stop_count
       FROM delivery_runs dr
       JOIN distributors d ON d.id = dr.distributor_id
       ${whereClause}
       ORDER BY dr.delivery_date DESC, dr.id DESC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset],
    );

    return { rows, total: Number(countRow.total) };
  },

  async findRunById(id, executor = db) {
    const [rows] = await executor.execute(
      `SELECT ${RUN_SELECT}
       FROM delivery_runs dr
       JOIN distributors d ON d.id = dr.distributor_id
       WHERE dr.id = ?
       LIMIT 1`,
      [id],
    );
    return rows[0] ?? null;
  },

  async findRunByIdForUpdate(id, executor) {
    const [rows] = await executor.execute(
      `SELECT ${RUN_SELECT}
       FROM delivery_runs dr
       JOIN distributors d ON d.id = dr.distributor_id
       WHERE dr.id = ?
       LIMIT 1
       FOR UPDATE OF dr`,
      [id],
    );
    return rows[0] ?? null;
  },

  async findStopsByRunId(runId, executor = db) {
    const [rows] = await executor.execute(
      `SELECT ${STOP_SELECT}
       FROM delivery_stops ds
       JOIN customers c ON c.id = ds.customer_id
       LEFT JOIN invoices i ON i.id = ds.invoice_id
       WHERE ds.delivery_run_id = ?
       ORDER BY ds.stop_number ASC, ds.id ASC`,
      [runId],
    );
    return rows;
  },

  async findStopByIdForUpdate(runId, stopId, executor) {
    const [rows] = await executor.execute(
      `SELECT ${STOP_SELECT}
       FROM delivery_stops ds
       JOIN customers c ON c.id = ds.customer_id
       LEFT JOIN invoices i ON i.id = ds.invoice_id
       WHERE ds.delivery_run_id = ? AND ds.id = ?
       LIMIT 1
       FOR UPDATE OF ds`,
      [runId, stopId],
    );
    return rows[0] ?? null;
  },

  async createRun(header, stops, executor) {
    const [result] = await executor.execute(
      `INSERT INTO delivery_runs
        (run_number, distributor_id, delivery_date, van_number_snapshot, status, notes, created_by)
       VALUES (?, ?, ?, ?, 'planned', ?, ?)`,
      [
        header.runNumber,
        header.distributorId,
        header.deliveryDate,
        header.vanNumberSnapshot,
        header.notes,
        header.createdBy,
      ],
    );
    const runId = String(result.insertId);

    for (const stop of stops) {
      await executor.execute(
        `INSERT INTO delivery_stops
          (delivery_run_id, customer_id, invoice_id, stop_number,
           customer_name_snapshot, address_snapshot, contact_snapshot,
           delivered_quantity, milk_quantity, empty_cans_returned, cash_collected_paise, status, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          runId,
          stop.customerId,
          stop.invoiceId,
          stop.stopNumber,
          stop.customerNameSnapshot,
          stop.addressSnapshot,
          stop.contactSnapshot,
          stop.deliveredQuantityFormatted,
          stop.milkQuantityFormatted,
          stop.emptyCansReturnedFormatted,
          stop.cashCollectedPaise,
          stop.status,
          stop.notes,
        ],
      );
    }

    return runId;
  },

  async updateRunStatus(id, status, notes, hasNotes, executor) {
    if (hasNotes) {
      await executor.execute('UPDATE delivery_runs SET status = ?, notes = ? WHERE id = ?', [status, notes, id]);
    } else {
      await executor.execute('UPDATE delivery_runs SET status = ? WHERE id = ?', [status, id]);
    }
    return this.findRunById(id, executor);
  },

  async updateStopFields(runId, stopId, updates, values, executor) {
    if (updates.length > 0) {
      await executor.execute(
        `UPDATE delivery_stops SET ${updates.join(', ')} WHERE delivery_run_id = ? AND id = ?`,
        [...values, runId, stopId],
      );
    }
    const [rows] = await executor.execute(
      `SELECT ${STOP_SELECT}
       FROM delivery_stops ds
       JOIN customers c ON c.id = ds.customer_id
       LEFT JOIN invoices i ON i.id = ds.invoice_id
       WHERE ds.delivery_run_id = ? AND ds.id = ?
       LIMIT 1`,
      [runId, stopId],
    );
    return rows[0] ?? null;
  },
};
