'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2, PackageCheck } from 'lucide-react';
import { useInventory } from '@/lib/mockStore';
import { TransferItem } from '@/lib/types';

export default function ReceiveTransferPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { transfers, variants, stores, receiveTransfer } = useInventory();

  const transfer = transfers.find((t) => t.id === params.id);
  const [items, setItems] = useState<TransferItem[]>([]);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (transfer && items.length === 0) {
      setItems(
        transfer.items.map((i) => ({
          variantId: i.variantId,
          sentQty: i.sentQty,
          receivedQty: transfer.status === 'RECEIVED' ? i.receivedQty : i.sentQty,
          discrepancyNote: i.discrepancyNote ?? '',
        }))
      );
    }
  }, [transfer, items.length]);

  if (!transfer) {
    return (
      <div className="space-y-4">
        <Link
          href="/transfers"
          className="inline-flex items-center gap-1.5 text-sm text-stone-600 hover:text-stone-900"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Transfers
        </Link>
        <p className="text-sm text-stone-700">Transfer challan not found.</p>
      </div>
    );
  }

  const fromStore = stores.find((s) => s.id === transfer.fromStoreId)?.name ?? transfer.fromStoreId;
  const toStore = stores.find((s) => s.id === transfer.toStoreId)?.name ?? transfer.toStoreId;

  const updateQty = (variantId: string, receivedQty: number) => {
    setItems((prev) =>
      prev.map((row) =>
        row.variantId === variantId
          ? { ...row, receivedQty: Math.max(0, Math.min(row.sentQty, receivedQty)) }
          : row
      )
    );
  };

  const updateNote = (variantId: string, discrepancyNote: string) => {
    setItems((prev) =>
      prev.map((row) => (row.variantId === variantId ? { ...row, discrepancyNote } : row))
    );
  };

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await receiveTransfer(transfer.id, items);
      router.push('/transfers');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex items-center justify-between">
        <Link
          href="/transfers"
          className="inline-flex items-center gap-1.5 text-sm text-stone-600 hover:text-stone-900"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Transfers
        </Link>
        <span className="font-mono text-xs px-2.5 py-1 rounded bg-amber-100 text-amber-900 font-semibold">
          {transfer.challanNo}
        </span>
      </div>

      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-[#9A7838]">
          Inward Stock Verification
        </p>
        <h1 className="text-2xl font-bold text-stone-900">Receive Inter-Store Challan</h1>
        <p className="text-sm text-stone-600 mt-1">
          {fromStore} → <strong className="text-stone-900">{toStore}</strong> • Carrier: {transfer.carrier}
        </p>
      </div>

      {transfer.status === 'RECEIVED' ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 flex items-center gap-3 text-sm text-emerald-900">
          <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
          <span>This transfer challan has already been marked as received.</span>
        </div>
      ) : (
        <form
          onSubmit={handleConfirm}
          className="bg-white border border-stone-200 rounded-xl p-5 space-y-4"
        >
          <div className="space-y-3">
            {items.map((item) => {
              const variant = variants.find((v) => v.id === item.variantId);
              return (
                <div
                  key={item.variantId}
                  className="rounded-lg border border-stone-200 p-3.5 space-y-2.5 bg-[#FAF7F2]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-mono text-xs font-semibold text-[#9A7838]">
                        {variant?.sku ?? item.variantId}
                      </p>
                      <p className="text-sm font-medium text-stone-900">
                        {variant?.styleName ?? 'Garment Variant'}{' '}
                        {variant ? `(${variant.color} • ${variant.size})` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 text-xs">
                      <span className="text-stone-500">Sent: {item.sentQty}</span>
                      <label className="font-medium text-stone-800">
                        Received:
                        <input
                          type="number"
                          min={0}
                          max={item.sentQty}
                          value={item.receivedQty}
                          onChange={(e) => updateQty(item.variantId, Number(e.target.value))}
                          className="ml-1.5 w-16 rounded border border-stone-300 bg-white px-2 py-1 text-sm font-mono"
                        />
                      </label>
                    </div>
                  </div>

                  {item.receivedQty < item.sentQty && (
                    <input
                      type="text"
                      value={item.discrepancyNote ?? ''}
                      onChange={(e) => updateNote(item.variantId, e.target.value)}
                      placeholder="Shortage / damage discrepancy note"
                      className="w-full rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs"
                    />
                  )}
                </div>
              );
            })}
          </div>

          <button
            type="submit"
            disabled={submitting || items.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#1C1B1A] text-[#FAF7F2] text-sm font-medium hover:bg-stone-800 disabled:opacity-50"
          >
            <PackageCheck className="w-4 h-4" />
            {submitting ? 'Confirming Receipt...' : 'Confirm Inward Receipt'}
          </button>
        </form>
      )}
    </div>
  );
}