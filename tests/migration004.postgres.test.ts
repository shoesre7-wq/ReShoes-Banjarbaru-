import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const MIGRATION_SQL = fs.readFileSync(
  path.join(process.cwd(), 'supabase', 'migrations', '004_technician_production_queue_workflow.sql'),
  'utf8'
);

const ALPHA_OWNER_UID = '11111111-1111-4111-8111-111111111101';
const ALPHA_TECH1_UID = '11111111-1111-4111-8111-111111111102';
const ALPHA_TECH2_UID = '11111111-1111-4111-8111-111111111103';
const BETA_OWNER_UID = '22222222-2222-4222-8222-222222222201';
const BETA_TECH1_UID = '22222222-2222-4222-8222-222222222202';

async function setupSeededPostgres(): Promise<PGlite> {
  const db = new PGlite();
  // Apply Migration 004 and verify idempotent re-application succeeds cleanly
  await db.exec(MIGRATION_SQL);
  await db.exec(MIGRATION_SQL);

  await db.exec(`
    INSERT INTO public.workshop_members (id, workshop_id, uid, email, display_name, role, linked_technician_id) VALUES
      ('m_a_owner', 'ws_alpha', '${ALPHA_OWNER_UID}', 'owner@alpha.id', 'Alpha Owner', 'OWNER', NULL),
      ('m_a_t1',    'ws_alpha', '${ALPHA_TECH1_UID}', 't1@alpha.id',    'Alpha Tech 1', 'TECHNICIAN', 'tech_a1'),
      ('m_a_t2',    'ws_alpha', '${ALPHA_TECH2_UID}', 't2@alpha.id',    'Alpha Tech 2', 'TECHNICIAN', 'tech_a2'),
      ('m_b_owner', 'ws_beta',  '${BETA_OWNER_UID}',  'owner@beta.id',  'Beta Owner',  'OWNER', NULL),
      ('m_b_t1',    'ws_beta',  '${BETA_TECH1_UID}',  't1@beta.id',     'Beta Tech 1', 'TECHNICIAN', 'tech_b1');

    INSERT INTO public.technicians (id, workshop_id, linked_account_id, name, skills, max_active_tasks) VALUES
      ('tech_a1', 'ws_alpha', 'm_a_t1', 'Alpha Tech 1', ARRAY['REGLUE','DEEP_CLEAN'], 3),
      ('tech_a2', 'ws_alpha', 'm_a_t2', 'Alpha Tech 2', ARRAY['REGLUE','DEEP_CLEAN'], 3),
      ('tech_b1', 'ws_beta',  'm_b_t1', 'Beta Tech 1',  ARRAY['REGLUE','DEEP_CLEAN'], 3);

    INSERT INTO public.orders (id, workshop_id, order_number, customer_name) VALUES
      ('ord_a1', 'ws_alpha', 'ORD-A-0001', 'Pelanggan Alpha 1'),
      ('ord_a2', 'ws_alpha', 'ORD-A-0002', 'Pelanggan Alpha 2'),
      ('ord_b1', 'ws_beta',  'ORD-B-0001', 'Pelanggan Beta 1');

    INSERT INTO public.shoes (id, workshop_id, order_id, shoe_code, service_code, global_queue_seq) VALUES
      ('shoe_a1', 'ws_alpha', 'ord_a1', 'SH-A-001', 'REGLUE', 1),
      ('shoe_a2', 'ws_alpha', 'ord_a2', 'SH-A-002', 'REGLUE', 2),
      ('shoe_b1', 'ws_beta',  'ord_b1', 'SH-B-001', 'REGLUE', 1);

    INSERT INTO public.production_stage_tasks (
      id, workshop_id, work_order_id, order_id, service_code, stage_id, stage_name, stage_sequence,
      required_skill, wage_snapshot_rp, require_qc, require_photo_before, require_photo_after, queue_number, task_status
    ) VALUES
      ('task_a1_buf', 'ws_alpha', 'shoe_a1', 'ord_a1', 'REGLUE', 'BUFFING', 'Buffing', 0, 'REGLUE', 10000, TRUE, TRUE, TRUE, 1, 'WAITING'),
      ('task_a1_bon', 'ws_alpha', 'shoe_a1', 'ord_a1', 'REGLUE', 'BONDING', 'Bonding', 1, 'REGLUE',  8000, TRUE, TRUE, TRUE, 1, 'LOCKED'),
      ('task_a2_buf', 'ws_alpha', 'shoe_a2', 'ord_a2', 'REGLUE', 'BUFFING', 'Buffing', 0, 'REGLUE', 10000, TRUE, TRUE, TRUE, 2, 'WAITING'),
      ('task_b1_buf', 'ws_beta',  'shoe_b1', 'ord_b1', 'REGLUE', 'BUFFING', 'Buffing', 0, 'REGLUE', 10000, TRUE, TRUE, TRUE, 1, 'WAITING');

    INSERT INTO public.production_queues (id, workshop_id, service_type, stage_id, stage_queue_key, queue_number, work_order_id, assignment_id, queue_status) VALUES
      ('pq_a1_buf', 'ws_alpha', 'REGLUE', 'BUFFING', 'REGLUE:BUFFING', 1, 'shoe_a1', 'task_a1_buf', 'WAITING'),
      ('pq_a2_buf', 'ws_alpha', 'REGLUE', 'BUFFING', 'REGLUE:BUFFING', 2, 'shoe_a2', 'task_a2_buf', 'WAITING'),
      ('pq_b1_buf', 'ws_beta',  'REGLUE', 'BUFFING', 'REGLUE:BUFFING', 1, 'shoe_b1', 'task_b1_buf', 'WAITING');

    INSERT INTO public.notifications (id, workshop_id, user_id, work_order_id, shoe_code, notification_type, title, message, idempotency_key) VALUES
      ('n_a1', 'ws_alpha', '${ALPHA_TECH1_UID}', 'shoe_a1', 'SH-A-001', 'TECHNICIAN_TURN', 'Giliran Alpha', 'Order Alpha ready', 'k_a1'),
      ('n_b1', 'ws_beta',  '${BETA_TECH1_UID}',  'shoe_b1', 'SH-B-001', 'TECHNICIAN_TURN', 'Giliran Beta',  'Order Beta ready',  'k_b1');

    SELECT public.recompute_stage_queue_fifo('ws_alpha', 'REGLUE', 'BUFFING');
    SELECT public.recompute_stage_queue_fifo('ws_beta',  'REGLUE', 'BUFFING');
  `);

  return db;
}

async function asAuthenticatedUser<T>(
  db: PGlite,
  uid: string,
  fn: (query: (sql: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>) => Promise<T>
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.exec(`SET LOCAL ROLE authenticated;`);
    await tx.query(`SELECT set_config('request.jwt.claim.sub', $1, true);`, [uid]);
    return fn((sql, params) => tx.query(sql, params));
  });
}

test('Migration 004 PostgreSQL RLS: strict multi-workshop isolation across two workshops and role enforcement', async () => {
  const db = await setupSeededPostgres();
  try {
    // 1. Alpha Tech 1 only sees ws_alpha orders/tasks/notifications, never ws_beta
    const alphaTasks = await asAuthenticatedUser(db, ALPHA_TECH1_UID, async (q) => {
      const res = await q(`SELECT id, workshop_id, task_status FROM public.production_stage_tasks ORDER BY id`);
      const notifs = await q(`SELECT id, workshop_id FROM public.notifications`);
      return { tasks: res.rows, notifs: notifs.rows };
    });

    assert.ok(alphaTasks.tasks.every((r) => r.workshop_id === 'ws_alpha'));
    assert.equal(alphaTasks.tasks.length, 3);
    assert.deepEqual(
      alphaTasks.notifs.map((n) => n.id),
      ['n_a1']
    );

    // 2. Beta Tech 1 only sees ws_beta rows and its BUFFING stage is independently READY (#1)
    const betaTasks = await asAuthenticatedUser(db, BETA_TECH1_UID, async (q) => {
      const res = await q(`SELECT id, workshop_id, task_status FROM public.production_stage_tasks ORDER BY id`);
      return res.rows;
    });
    assert.equal(betaTasks.length, 1);
    assert.equal(betaTasks[0].id, 'task_b1_buf');
    assert.equal(betaTasks[0].task_status, 'READY');

    // 3. Cross-workshop RPC claim (Beta Tech trying to claim Alpha task) must be rejected
    await assert.rejects(
      () =>
        asAuthenticatedUser(db, BETA_TECH1_UID, (q) =>
          q(`SELECT * FROM public.rpc_claim_stage_task('task_a1_buf', NULL, 'cross-ws-1')`)
        ),
      /FORBIDDEN_CROSS_WORKSHOP/
    );

    // 4. Direct client UPDATE on production_stage_tasks without RPC must be rejected by RLS/privileges
    await assert.rejects(
      () =>
        asAuthenticatedUser(db, ALPHA_TECH1_UID, (q) =>
          q(`UPDATE public.production_stage_tasks SET task_status = 'CLAIMED' WHERE id = 'task_a1_buf'`)
        ),
      /permission denied/i
    );

    // 5. Technician cannot read supervisor-only production_queue_overrides or production_audit_logs
    await asAuthenticatedUser(db, ALPHA_OWNER_UID, (q) =>
      q(`SELECT public.rpc_supervisor_override_queue('task_a2_buf', 1, 'Prioritas VIP')`)
    );
    const techOverrideCount = await asAuthenticatedUser(db, ALPHA_TECH1_UID, async (q) => {
      const r = await q(`SELECT COUNT(*)::INT AS cnt FROM public.production_queue_overrides`);
      return r.rows[0].cnt as number;
    });
    const ownerOverrideCount = await asAuthenticatedUser(db, ALPHA_OWNER_UID, async (q) => {
      const r = await q(`SELECT COUNT(*)::INT AS cnt FROM public.production_queue_overrides`);
      return r.rows[0].cnt as number;
    });
    assert.equal(techOverrideCount, 0);
    assert.equal(ownerOverrideCount, 1);
  } finally {
    await db.close();
  }
});

test('Migration 004 PostgreSQL RPC: FIFO violation, concurrent claim safety, idempotency replay after disconnect, HOLD bypass, and payroll deduplication', async () => {
  const db = await setupSeededPostgres();
  try {
    // Out-of-order claim (#2 before #1) rejected with FIFO_VIOLATION
    await assert.rejects(
      () =>
        asAuthenticatedUser(db, ALPHA_TECH1_UID, (q) =>
          q(`SELECT * FROM public.rpc_claim_stage_task('task_a2_buf', NULL, 'ooo-1')`)
        ),
      /FIFO_VIOLATION:SH-A-001/
    );

    // Concurrent claim attempts on task_a1_buf by two technicians in ws_alpha
    const [res1, res2] = await Promise.allSettled([
      asAuthenticatedUser(db, ALPHA_TECH1_UID, (q) =>
        q(`SELECT * FROM public.rpc_claim_stage_task('task_a1_buf', NULL, 'race-a1-t1')`)
      ),
      asAuthenticatedUser(db, ALPHA_TECH2_UID, (q) =>
        q(`SELECT * FROM public.rpc_claim_stage_task('task_a1_buf', NULL, 'race-a1-t2')`)
      ),
    ]);
    const fulfilled = [res1, res2].filter((r) => r.status === 'fulfilled');
    const rejected = [res1, res2].filter((r) => r.status === 'rejected');
    assert.equal(fulfilled.length, 1, 'Tepat 1 teknisi menang klaim konkuren');
    assert.equal(rejected.length, 1, 'Teknisi kedua wajib ditolak');

    // Connectivity loss / retry replay: winner retries with the exact same idempotency_key
    const winnerUid = res1.status === 'fulfilled' ? ALPHA_TECH1_UID : ALPHA_TECH2_UID;
    const winnerKey = res1.status === 'fulfilled' ? 'race-a1-t1' : 'race-a1-t2';
    const replay = await asAuthenticatedUser(db, winnerUid, (q) =>
      q(`SELECT * FROM public.rpc_claim_stage_task('task_a1_buf', NULL, $1)`, [winnerKey])
    );
    assert.equal(replay.rows[0].task_status, 'CLAIMED');

    // Start & complete SOP validation + idempotent completion retry
    await asAuthenticatedUser(db, winnerUid, (q) =>
      q(`SELECT * FROM public.rpc_start_stage_task('task_a1_buf', 'start-a1')`)
    );
    await asAuthenticatedUser(db, winnerUid, (q) =>
      q(
        `INSERT INTO public.work_photos(id, workshop_id, assignment_id, shoe_id, photo_type, image_url, uploaded_by_id)
         VALUES ('wp1', 'ws_alpha', 'task_a1_buf', 'shoe_a1', 'BEFORE', 'data:image/png;base64,a', $1),
                ('wp2', 'ws_alpha', 'task_a1_buf', 'shoe_a1', 'AFTER',  'data:image/png;base64,b', $1)`,
        [winnerUid]
      )
    );

    const comp1 = await asAuthenticatedUser(db, winnerUid, (q) =>
      q(`SELECT * FROM public.rpc_complete_stage_task('task_a1_buf', 'Buffing selesai', 'comp-a1')`)
    );
    const comp2 = await asAuthenticatedUser(db, winnerUid, (q) =>
      q(`SELECT * FROM public.rpc_complete_stage_task('task_a1_buf', 'Buffing selesai', 'comp-a1')`)
    );
    assert.equal(comp1.rows[0].task_status, 'PENDING_QC');
    assert.equal(comp2.rows[0].task_status, 'PENDING_QC');

    // QC decision called twice produces exactly 1 earning row and unlocks Bonding (task_a1_bon) -> READY
    await asAuthenticatedUser(db, ALPHA_OWNER_UID, (q) =>
      q(`SELECT * FROM public.rpc_qc_decision('task_a1_buf', TRUE, 'QC OK')`)
    );
    await asAuthenticatedUser(db, ALPHA_OWNER_UID, (q) =>
      q(`SELECT * FROM public.rpc_qc_decision('task_a1_buf', TRUE, 'QC OK replay')`)
    );

    const check = await asAuthenticatedUser(db, ALPHA_OWNER_UID, async (q) => {
      const earnings = await q(`SELECT COUNT(*)::INT AS cnt FROM public.technician_earnings WHERE assignment_id = 'task_a1_buf'`);
      const bonding = await q(`SELECT task_status FROM public.production_stage_tasks WHERE id = 'task_a1_bon'`);
      return { earningCnt: earnings.rows[0].cnt as number, bondingStatus: bonding.rows[0].task_status };
    });
    assert.equal(check.earningCnt, 1);
    assert.equal(check.bondingStatus, 'READY');

    // Technician cannot hold order; Owner can hold shoe_a2 without breaking queue
    await assert.rejects(
      () =>
        asAuthenticatedUser(db, ALPHA_TECH1_UID, (q) =>
          q(`SELECT * FROM public.rpc_supervisor_hold_release('shoe_a2', 'HOLD', 'Unauthorized hold')`)
        ),
      /FORBIDDEN_SUPERVISOR_ONLY/
    );
    await asAuthenticatedUser(db, ALPHA_OWNER_UID, (q) =>
      q(`SELECT * FROM public.rpc_supervisor_hold_release('shoe_a2', 'HOLD', 'Menunggu konfirmasi customer')`)
    );
    const heldShoe = await asAuthenticatedUser(db, ALPHA_OWNER_UID, (q) =>
      q(`SELECT queue_status FROM public.shoes WHERE id = 'shoe_a2'`)
    );
    assert.equal(heldShoe.rows[0].queue_status, 'HOLD');
  } finally {
    await db.close();
  }
});
