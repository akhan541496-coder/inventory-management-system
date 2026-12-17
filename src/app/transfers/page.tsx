"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Eye, FileText, PackageCheck, Plus, Truck } from "lucide-react";
import { useInventory } from "@/lib/mockStore";

export default function TransfersListPage() {
  const { transfers, stores, variants } = useInventory();
  const [me, setMe] = useState<{ role?: string; storeId?: string | null }>({});

  useEffect(() => {
    fetch("/api/me", { cache: "no-store" })
      .then((res) => res.text())
      .then((raw) => {
        if (!raw) return;
        const data = JSON.parse(raw);
        if (data?.profile) {
          setMe({
            role: data.profile.role,
            storeId: data.profile.storeId ?? null,
          });
        }
      })
      .catch(() => {});
  }, []);

  const getStoreName = (id: string) =>
    stores.find((s) => s.id === id)?.name ?? id;

  const safeTransfers = Array.isArray(transfers) ? transfers : [];
  const canCreateChallan =
    me.role === "OWNER_ADMIN" || me.role === "STORE_MANAGER";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-stone-900">
            Inter-Store Transfers
          </h1>
          <p className="text-sm text-stone-600">
            Track garments in transit between stores. Only the receiving store
            manager can verify and approve incoming challans.
          </p>
        </div>

        {canCreateChallan && (
          <Link
            href="/transfers/new"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#1C1B1A] text-[#FAF7F2] text-sm font-medium hover:bg-stone-800"
          >
            <Plus className="w-4 h-4 text-[#D4AF37]" />
            New Dispatch Challan
          </Link>
        )}
      </div>

      {safeTransfers.length === 0 ? (
        <div className="bg-white border border-stone-200 rounded-xl p-8 text-center text-sm text-stone-500">
          No inter-store transfers recorded yet. Click{" "}
          <span className="font-semibold text-stone-800">
            New Dispatch Challan
          </span>{" "}
          to move stock between Vadodara Boutique, Mumbai Studio, and Delhi
          Studio.
        </div>
      ) : (
        <div className="space-y-3">
          {safeTransfers.map((tr) => {
            const items = Array.isArray(tr.items) ? tr.items : [];
            const totalUnits = items.reduce(
              (sum, i) => sum + (Number(i.sentQty) || 0),
              0
            );

            const canApproveChallan =
              tr.status === "IN_TRANSIT" &&
              me.role === "STORE_MANAGER" &&
              me.storeId === tr.toStoreId;

            return (
              <div
                key={tr.id}
                className="bg-white border border-stone-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono font-bold text-sm text-stone-900">
                      #{tr.challanNo}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                        tr.status === "IN_TRANSIT"
                          ? "bg-amber-100 text-amber-900"
                          : "bg-emerald-100 text-emerald-900"
                      }`}
                    >
                      {tr.status === "IN_TRANSIT" ? (
                        <Truck className="w-3 h-3" />
                      ) : (
                        <PackageCheck className="w-3 h-3" />
                      )}
                      {tr.status}
                    </span>
                    {tr.carrier && (
                      <span className="text-xs text-stone-500">
                        via {tr.carrier}
                      </span>
                    )}
                    {tr.status === "IN_TRANSIT" && !canApproveChallan && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-semibold text-stone-600">
                        <Eye className="w-3 h-3" />
                        View Only
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 text-sm font-medium text-stone-800">
                    <span>{getStoreName(tr.fromStoreId)}</span>
                    <ArrowRight className="w-4 h-4 text-stone-400" />
                    <span>{getStoreName(tr.toStoreId)}</span>
                    <span className="text-xs font-normal text-stone-500 ml-2">
                      ({totalUnits} {totalUnits === 1 ? "piece" : "pieces"})
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1">
                    {items.map((item) => {
                      const v = variants.find((vr) => vr.id === item.variantId);
                      return (
                        <span
                          key={item.variantId}
                          className="text-xs font-mono bg-[#FAF7F2] border border-stone-200 px-2 py-0.5 rounded"
                        >
                          {v?.sku ?? item.variantId} × {item.sentQty}
                        </span>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <span className="text-xs text-stone-500">
                    {tr.dispatchedAt
                      ? new Date(tr.dispatchedAt).toLocaleString("en-IN")
                      : ""}
                  </span>

                  <Link
                    href={`/transfers/${tr.id}/challan`}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-stone-300 bg-[#FAF7F2] text-stone-800 text-xs font-medium hover:bg-stone-100"
                  >
                    <FileText className="w-3.5 h-3.5 text-stone-600" />
                    A4 Challan
                  </Link>

                  {canApproveChallan && (
                    <Link
                      href={`/transfers/${tr.id}/receive`}
                      className="px-4 py-2 rounded-lg bg-[#B69352] text-[#1C1B1A] text-xs font-bold hover:opacity-95"
                    >
                      Verify & Receive
                    </Link>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}