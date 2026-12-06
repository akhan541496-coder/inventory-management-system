'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Papa from 'papaparse';
import { CheckCircle2, Download, Upload } from 'lucide-react';
import { useInventory } from '@/lib/mockStore';
import { Variant } from '@/lib/types';

interface ParsedRow {
  sku: string;
  styleName: string;
  category: string;
  color: string;
  size: Variant['size'];
  mrp: number;
  hsnCode: string;
  gstPercent: number;
  storeId: string;
  qty: number;
}

export default function BulkImportPage() {
  const router = useRouter();
  const { stores, importVariants } = useInventory();
  const [rows, setRows] = useState<ParsedRow[]>([]);
  const [fileName, setFileName] = useState('');

  const downloadTemplate = () => {
    const sample = [
      'sku,styleName,category,color,size,mrp,hsnCode,gstPercent,storeId,qty',
      'AK-SHAR-EMR-M,Emerald Silk Sharara,Festive,Emerald Green,M,28500,6204,12,store-mum,8',
      'AK-DUP-GLD-OS,Banarasi Zari Dupatta,Bridal,Gold,OS,12000,6214,12,store-del,12',
    ].join('\n');

    const blob = new Blob([sample], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'amrin-khan-stock-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFile = (file: File) => {
    setFileName(file.name);
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: true,
      complete: (result) => {
        const cleaned: ParsedRow[] = result.data.map((r) => ({
          sku: (r.sku || '').trim().toUpperCase(),
          styleName: (r.styleName || '').trim(),
          category: (r.category || 'Festive').trim(),
          color: (r.color || '').trim(),
          size: ((r.size || 'M').trim().toUpperCase() as Variant['size']),
          mrp: Number(r.mrp) || 0,
          hsnCode: (r.hsnCode || '6204').trim(),
          gstPercent: Number(r.gstPercent) || 12,
          storeId: (r.storeId || stores[0]?.id || 'store-mum').trim(),
          qty: Number(r.qty) || 0,
        }));
        setRows(cleaned.filter((r) => r.sku && r.styleName));
      },
    });
  };

  const handleCommit = () => {
    if (!rows.length) return;
    importVariants(rows);
    router.push('/catalog');
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-stone-900">Bulk CSV Stock Import</h1>
          <p className="text-sm text-stone-600">
            Upload existing Amrin Khan garments in bulk instead of entering them one by one.
          </p>
        </div>

        <button
          onClick={downloadTemplate}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-stone-300 bg-white text-sm font-medium text-stone-800 hover:bg-stone-50"
        >
          <Download className="w-4 h-4 text-[#9A7838]" />
          Download Sample CSV
        </button>
      </div>

      <label className="flex flex-col items-center justify-center border-2 border-dashed border-stone-300 rounded-xl p-10 bg-white hover:border-[#B69352] cursor-pointer transition">
        <Upload className="w-8 h-8 text-[#9A7838] mb-2" />
        <span className="text-sm font-medium text-stone-900">
          {fileName ? `Selected: ${fileName}` : 'Click to select a .CSV stock sheet'}
        </span>
        <span className="text-xs text-stone-500 mt-1">
          Columns: sku, styleName, category, color, size, mrp, hsnCode, gstPercent, storeId, qty
        </span>
        <input
          type="file"
          accept=".csv"
          className="hidden"
          onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])}
        />
      </label>

      {rows.length > 0 && (
        <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 bg-[#FAF7F2] border-b border-stone-200 flex items-center justify-between">
            <span className="text-sm font-semibold text-stone-800">
              Preview ({rows.length} valid rows ready)
            </span>
            <button
              onClick={handleCommit}
              className="inline-flex items-center gap-2 px-4 py-1.5 rounded-lg bg-[#1C1B1A] text-[#FAF7F2] text-sm font-medium hover:bg-stone-800"
            >
              <CheckCircle2 className="w-4 h-4 text-[#D4AF37]" />
              Commit Opening Stock
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-stone-200 text-stone-500 uppercase">
                <tr>
                  <th className="py-2.5 px-4">SKU</th>
                  <th className="py-2.5 px-4">Style</th>
                  <th className="py-2.5 px-4">Color / Size</th>
                  <th className="py-2.5 px-4">MRP</th>
                  <th className="py-2.5 px-4">Store</th>
                  <th className="py-2.5 px-4 text-right">Qty</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {rows.map((r) => (
                  <tr key={r.sku}>
                    <td className="py-2.5 px-4 font-mono font-semibold">{r.sku}</td>
                    <td className="py-2.5 px-4">{r.styleName}</td>
                    <td className="py-2.5 px-4">
                      {r.color} ({r.size})
                    </td>
                    <td className="py-2.5 px-4">₹{r.mrp.toLocaleString('en-IN')}</td>
                    <td className="py-2.5 px-4">{r.storeId}</td>
                    <td className="py-2.5 px-4 text-right font-semibold">{r.qty}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}