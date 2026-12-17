import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { pool } from '@/lib/db';

async function getCaller() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;

  const cookieStore = await cookies();
  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll() {},
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const res = await pool.query(
    `select id, role, lower(trim(store_id)) as "storeId" from profiles where id = $1 limit 1`,
    [user.id]
  );
  return res.rows[0] ?? null;
}

function matchesStore(userStoreId: string | null, targetStoreId: string): boolean {
  const u = (userStoreId ?? '').toLowerCase();
  const t = (targetStoreId ?? '').toLowerCase();
  if (!u || !t) return false;
  if (u === t) return true;
  if (u.includes('mum') && t.includes('mum')) return true;
  if (u.includes('del') && t.includes('del')) return true;
  if (u.includes('vad') && t.includes('vad')) return true;
  return false;
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const caller = await getCaller();
  if (!caller || (caller.role !== 'OWNER_ADMIN' && caller.role !== 'STORE_MANAGER')) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  const { id } = await context.params;
  const body = (await req.json()) as { action?: 'APPROVE' | 'DISPATCH' };
  const action = body.action;

  if (action !== 'APPROVE' && action !== 'DISPATCH') {
    return NextResponse.json({ error: 'Invalid stage action' }, { status: 400 });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const trRes = await client.query(
      `select id, challan_no, from_store_id, to_store_id, status
       from transfers where id = $1 or challan_no = $1 limit 1`,
      [id]
    );
    if (trRes.rowCount === 0) {
      throw new Error('Transfer challan not found.');
    }

    const transfer = trRes.rows[0];
    const [fromRes, toRes] = await Promise.all([
      client.query(`select id, name from stores where id = $1`, [transfer.from_store_id]),
      client.query(`select id, name from stores where id = $1`, [transfer.to_store_id]),
    ]);
    const fromStore = fromRes.rows[0] ?? { id: transfer.from_store_id, name: transfer.from_store_id };
    const toStore = toRes.rows[0] ?? { id: transfer.to_store_id, name: transfer.to_store_id };

    const isFromVadodara = fromStore.name.toLowerCase().includes('vadodara');
    const isToVadodara = toStore.name.toLowerCase().includes('vadodara');

    if (action === 'APPROVE') {
      if (transfer.status !== 'PENDING_APPROVAL') {
        throw new Error(`Challan is currently ${transfer.status} and cannot be approved.`);
      }

      const canApprove = isToVadodara
        ? caller.role === 'OWNER_ADMIN'
        : caller.role === 'STORE_MANAGER' && matchesStore(caller.storeId, toStore.id);

      if (!canApprove) {
        throw new Error(`Only ${toStore.name} can approve this challan.`);
      }

      await client.query(
        `update transfers
         set status = 'APPROVED_FOR_DISPATCH', approved_at = now()
         where id = $1`,
        [transfer.id]
      );

      // Notify Sending Store -> Dispatch button is now enabled!
      await client.query(
        `insert into notifications (title, message, transfer_id, recipient_role, recipient_store_id, can_approve, is_read)
         values ($1, $2, $3, $4, $5, true, false)`,
        [
          `Step 2 — Approved! Ready to Dispatch Challan #${transfer.challan_no}`,
          `${toStore.name} approved Challan #${transfer.challan_no}. Click "Dispatch Parcel" to ship stock to ${toStore.name}.`,
          transfer.id,
          isFromVadodara ? 'OWNER_ADMIN' : 'STORE_MANAGER',
          isFromVadodara ? null : fromStore.id,
        ]
      );

      // Notify Receiving Store -> Confirmation log
      await client.query(
        `insert into notifications (title, message, transfer_id, recipient_role, recipient_store_id, can_approve, is_read)
         values ($1, $2, $3, $4, $5, false, false)`,
        [
          `You Approved Challan #${transfer.challan_no} (${fromStore.name} → ${toStore.name})`,
          `Challan #${transfer.challan_no} approved. Awaiting physical dispatch from ${fromStore.name}.`,
          transfer.id,
          isToVadodara ? 'OWNER_ADMIN' : 'STORE_MANAGER',
          isToVadodara ? null : toStore.id,
        ]
      );

      if (!isFromVadodara && !isToVadodara) {
        await client.query(
          `insert into notifications (title, message, transfer_id, recipient_role, recipient_store_id, can_approve, is_read)
           values ($1, $2, $3, 'OWNER_ADMIN', null, false, false)`,
          [
            `Challan #${transfer.challan_no} Approved by ${toStore.name}`,
            `${toStore.name} approved Challan #${transfer.challan_no} from ${fromStore.name}. Ready for dispatch.`,
            transfer.id,
          ]
        );
      }
    }

    if (action === 'DISPATCH') {
      if (transfer.status !== 'APPROVED_FOR_DISPATCH') {
        throw new Error(`Challan must be approved by ${toStore.name} before dispatching.`);
      }

      const canDispatch = isFromVadodara
        ? caller.role === 'OWNER_ADMIN'
        : caller.role === 'STORE_MANAGER' && matchesStore(caller.storeId, fromStore.id);

      if (!canDispatch) {
        throw new Error(`Only ${fromStore.name} can dispatch this challan.`);
      }

      const itemsRes = await client.query(
        `select variant_id, sent_qty from transfer_items where transfer_id = $1`,
        [transfer.id]
      );

      let totalPieces = 0;

      for (const item of itemsRes.rows) {
        const qty = Number(item.sent_qty) || 0;
        if (qty <= 0) continue;
        totalPieces += qty;

        // Deduct from source available stock
        await client.query(
          `update inventory
           set available_qty = greatest(0, available_qty - $1), updated_at = now()
           where store_id = $2 and variant_id = $3`,
          [qty, fromStore.id, item.variant_id]
        );

        // Add to destination in_transit_qty
        await client.query(
          `insert into inventory (store_id, variant_id, available_qty, in_transit_qty)
           values ($1, $2, 0, $3)
           on conflict (store_id, variant_id)
           do update set in_transit_qty = inventory.in_transit_qty + $3, updated_at = now()`,
          [toStore.id, item.variant_id, qty]
        );

        // Log TRANSFER_OUT in audit trail
        await client.query(
          `insert into stock_movements (movement_type, store_id, variant_id, delta_qty, reference_code, actor_role)
           values ('TRANSFER_OUT', $1, $2, $3, $4, $5)`,
          [fromStore.id, item.variant_id, -qty, `CHALLAN #${transfer.challan_no}`, caller.role]
        );
      }

      await client.query(
        `update transfers
         set status = 'IN_TRANSIT', dispatched_at = now()
         where id = $1`,
        [transfer.id]
      );

      // Notify Receiving Store -> Scan QR / SKU & Confirm Receipt is now enabled!
      await client.query(
        `insert into notifications (title, message, transfer_id, recipient_role, recipient_store_id, can_approve, is_read)
         values ($1, $2, $3, $4, $5, true, false)`,
        [
          `Step 3 — Parcel Dispatched! Scan & Confirm Challan #${transfer.challan_no}`,
          `${fromStore.name} dispatched ${totalPieces} pcs to ${toStore.name}. Scan QR code or SKU / Product ID to confirm receipt.`,
          transfer.id,
          isToVadodara ? 'OWNER_ADMIN' : 'STORE_MANAGER',
          isToVadodara ? null : toStore.id,
        ]
      );

      // Notify Sending Store -> Confirmation log
      await client.query(
        `insert into notifications (title, message, transfer_id, recipient_role, recipient_store_id, can_approve, is_read)
         values ($1, $2, $3, $4, $5, false, false)`,
        [
          `Parcel Dispatched: Challan #${transfer.challan_no} (${fromStore.name} → ${toStore.name})`,
          `${totalPieces} pcs marked In Transit to ${toStore.name}. Awaiting QR scan confirmation at ${toStore.name}.`,
          transfer.id,
          isFromVadodara ? 'OWNER_ADMIN' : 'STORE_MANAGER',
          isFromVadodara ? null : fromStore.id,
        ]
      );

      if (!isFromVadodara && !isToVadodara) {
        await client.query(
          `insert into notifications (title, message, transfer_id, recipient_role, recipient_store_id, can_approve, is_read)
           values ($1, $2, $3, 'OWNER_ADMIN', null, false, false)`,
          [
            `Challan #${transfer.challan_no} Dispatched (${fromStore.name} → ${toStore.name})`,
            `${fromStore.name} dispatched ${totalPieces} pcs to ${toStore.name} (In Transit).`,
            transfer.id,
          ]
        );
      }
    }

    await client.query('COMMIT');
    return NextResponse.json({ ok: true });
  } catch (err) {
    await client.query('ROLLBACK');
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to update challan stage' },
      { status: 400 }
    );
  } finally {
    client.release();
  }
}