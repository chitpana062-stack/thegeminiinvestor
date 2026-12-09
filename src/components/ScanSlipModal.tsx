import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ImagePlus,
  Loader2,
  Plus,
  ScanLine,
  Trash2,
  X,
} from 'lucide-react';
import { validateTransaction } from '../services/portfolio';
import { Transaction, TransactionType } from '../types/portfolio';
import { generateAutoNote } from '../utils/format';

interface SelectedSlipImage {
  id: string;
  name: string;
  previewUrl: string;
  imageBase64: string;
  mimeType: string;
}

export interface ScannedSlipRow {
  id: string;
  symbol: string | null;
  side: TransactionType | null;
  quantity: number | null;
  price: number | null;
  fee: number | null;
  date: string | null;
  currency: string | null;
}

interface ScanSlipModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingTransactions: Transaction[];
  onSaveAll: (transactions: Omit<Transaction, 'id' | 'createdAt'>[]) => void;
}

function readFileAsBase64(file: File): Promise<SelectedSlipImage> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.split(',')[1] || '';
      resolve({
        id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: file.name,
        previewUrl: result,
        imageBase64: base64,
        mimeType: file.type || 'image/png',
      });
    };
    reader.onerror = () => reject(new Error(`ไม่สามารถอ่านไฟล์ ${file.name} ได้`));
    reader.readAsDataURL(file);
  });
}

export const ScanSlipModal: React.FC<ScanSlipModalProps> = ({
  isOpen,
  onClose,
  existingTransactions,
  onSaveAll,
}) => {
  const [images, setImages] = useState<SelectedSlipImage[]>([]);
  const [rows, setRows] = useState<ScannedSlipRow[] | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const resetAll = () => {
    setImages([]);
    setRows(null);
    setError(null);
    setIsScanning(false);
  };

  const handleClose = () => {
    resetAll();
    onClose();
  };

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setError(null);

    const validFiles = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (validFiles.length === 0) {
      setError('กรุณาเลือกไฟล์รูปภาพเท่านั้น (PNG, JPG, WEBP)');
      return;
    }

    try {
      const loaded = await Promise.all(validFiles.map(readFileAsBase64));
      setImages((prev) => [...prev, ...loaded]);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถอ่านรูปภาพที่เลือกได้');
    }
  };

  const handleRemoveImage = (id: string) => {
    setImages((prev) => prev.filter((img) => img.id !== id));
  };

  const handleScan = async () => {
    if (images.length === 0) {
      setError('กรุณาเลือกหรือถ่ายรูปสลิปอย่างน้อย 1 รูป');
      return;
    }
    setIsScanning(true);
    setError(null);

    try {
      const res = await fetch('/api/scan-slip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          images: images.map((img) => ({
            imageBase64: img.imageBase64,
            mimeType: img.mimeType,
          })),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'ไม่สามารถวิเคราะห์สลิปได้ กรุณาลองใหม่อีกครั้ง');
      }

      const rawItems = Array.isArray(data.items) ? data.items : [];
      if (rawItems.length === 0) {
        setError('AI ไม่พบรายการซื้อ/ขายหุ้นในรูปภาพที่ส่งมา กรุณาตรวจสอบความชัดเจนของรูปภาพ');
        return;
      }

      const mapped: ScannedSlipRow[] = rawItems.map((item: Record<string, unknown>, idx: number) => {
        const rawSide = typeof item.side === 'string' ? item.side.toUpperCase().trim() : null;
        const side: TransactionType | null =
          rawSide === 'BUY' || rawSide === 'SELL' ? rawSide : null;

        const qty =
          typeof item.quantity === 'number' && Number.isFinite(item.quantity)
            ? item.quantity
            : null;
        const price =
          typeof item.price === 'number' && Number.isFinite(item.price) ? item.price : null;
        const fee =
          typeof item.fee === 'number' && Number.isFinite(item.fee) ? item.fee : null;

        return {
          id: `scan-${Date.now()}-${idx}`,
          symbol:
            typeof item.symbol === 'string' && item.symbol.trim()
              ? item.symbol.toUpperCase().trim()
              : null,
          side,
          quantity: qty,
          price,
          fee,
          date:
            typeof item.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.date.trim())
              ? item.date.trim()
              : null,
          currency:
            typeof item.currency === 'string' && item.currency.trim()
              ? item.currency.toUpperCase().trim()
              : null,
        };
      });

      setRows(mapped);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'เกิดข้อผิดพลาดระหว่างสแกนสลิป กรุณาลองใหม่อีกครั้ง'
      );
    } finally {
      setIsScanning(false);
    }
  };

  const updateRowField = <K extends keyof ScannedSlipRow>(
    id: string,
    field: K,
    value: ScannedSlipRow[K]
  ) => {
    setError(null);
    setRows((prev) =>
      prev ? prev.map((r) => (r.id === id ? { ...r, [field]: value } : r)) : null
    );
  };

  const removeRow = (id: string) => {
    setRows((prev) => (prev ? prev.filter((r) => r.id !== id) : null));
  };

  const addEmptyRow = () => {
    setRows((prev) => [
      ...(prev ?? []),
      {
        id: `manual-${Date.now()}`,
        symbol: null,
        side: 'BUY',
        quantity: null,
        price: null,
        fee: 0,
        date: new Date().toISOString().slice(0, 10),
        currency: 'USD',
      },
    ]);
  };

  const hasNullFields = useMemoCheckNulls(rows);

  const handleSaveAll = () => {
    if (!rows || rows.length === 0) {
      setError('ไม่มีรายการสำหรับบันทึก');
      return;
    }

    const candidates: Omit<Transaction, 'id' | 'createdAt'>[] = [];
    let simulatedLedger = [...existingTransactions];

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const rowNum = i + 1;

      if (!r.symbol || !r.symbol.trim()) {
        setError(`แถวที่ ${rowNum}: กรุณากรอกชื่อย่อหุ้น (Symbol)`);
        return;
      }
      if (r.side !== 'BUY' && r.side !== 'SELL') {
        setError(`แถวที่ ${rowNum}: กรุณาเลือกประเภท BUY หรือ SELL`);
        return;
      }
      if (!r.date || !/^\d{4}-\d{2}-\d{2}$/.test(r.date)) {
        setError(`แถวที่ ${rowNum}: กรุณาระบุวันที่ในรูปแบบ YYYY-MM-DD`);
        return;
      }
      if (r.quantity === null || !Number.isFinite(r.quantity) || r.quantity <= 0) {
        setError(`แถวที่ ${rowNum}: จำนวนหุ้นต้องมากกว่า 0`);
        return;
      }
      if (r.price === null || !Number.isFinite(r.price) || r.price <= 0) {
        setError(`แถวที่ ${rowNum}: ราคาต่อหุ้นต้องมากกว่า 0`);
        return;
      }

      const feeVal = r.fee !== null && Number.isFinite(r.fee) && r.fee >= 0 ? r.fee : 0;
      const ticker = r.symbol.toUpperCase().trim();

      const candidate: Omit<Transaction, 'id' | 'createdAt'> = {
        type: r.side,
        ticker,
        date: r.date,
        shares: r.quantity,
        price: r.price,
        fee: feeVal,
        note: generateAutoNote(r.side, ticker, r.quantity, r.price),
      };

      const validation = validateTransaction(simulatedLedger, candidate);
      if (!validation.valid) {
        setError(`แถวที่ ${rowNum} (${ticker}): ${validation.error}`);
        return;
      }

      simulatedLedger = [
        ...simulatedLedger,
        { ...candidate, id: `preview-${i}`, createdAt: Date.now() + i },
      ];
      candidates.push(candidate);
    }

    onSaveAll(candidates);
    handleClose();
  };

  const nullCellClass =
    'bg-amber-500/15 border-amber-400/70 text-amber-200 placeholder:text-amber-300/60 focus:border-amber-400';
  const normalCellClass =
    'bg-[#0B0F19] border-slate-800 text-white placeholder:text-slate-600 focus:border-blue-500';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="scan-modal-title"
    >
      <div
        className={`w-full ${
          rows ? 'max-w-5xl' : 'max-w-xl'
        } bg-[#131926] border border-slate-800 rounded-2xl shadow-2xl overflow-hidden max-h-[92vh] flex flex-col transition-all`}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800/80 shrink-0">
          <div className="flex items-center gap-2.5">
            <ScanLine className="w-5 h-5 text-emerald-400" />
            <div>
              <h3 id="scan-modal-title" className="text-base sm:text-lg font-semibold text-white">
                สแกนสลิปซื้อ/ขายหุ้นด้วย AI
              </h3>
              <p className="text-[11px] text-slate-400">
                รองรับสลิปภาษาไทยและอังกฤษ · เลือกได้หลายรูปพร้อมกัน
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="ปิดหน้าต่าง"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          {/* Hidden Inputs */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            onChange={(e) => {
              handleFilesSelected(e.target.files);
              e.target.value = '';
            }}
            className="hidden"
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={(e) => {
              handleFilesSelected(e.target.files);
              e.target.value = '';
            }}
            className="hidden"
          />

          {!rows ? (
            /* Step 1: Upload / Capture Multiple Slip Images */
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={isScanning}
                  onClick={() => fileInputRef.current?.click()}
                  className="border-2 border-dashed border-slate-700 hover:border-emerald-500/60 rounded-2xl p-5 flex flex-col items-center justify-center gap-2 bg-[#0B0F19] transition-colors cursor-pointer disabled:opacity-50"
                >
                  <ImagePlus className="w-7 h-7 text-emerald-400" />
                  <span className="text-xs sm:text-sm font-medium text-slate-200">
                    อัปโหลดรูปสลิป (หลายรูปได้)
                  </span>
                  <span className="text-[11px] text-slate-500">PNG, JPG, WEBP</span>
                </button>

                <button
                  type="button"
                  disabled={isScanning}
                  onClick={() => cameraInputRef.current?.click()}
                  className="border-2 border-dashed border-slate-700 hover:border-sky-500/60 rounded-2xl p-5 flex flex-col items-center justify-center gap-2 bg-[#0B0F19] transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Camera className="w-7 h-7 text-sky-400" />
                  <span className="text-xs sm:text-sm font-medium text-slate-200">
                    ถ่ายรูปสลิปจากกล้อง
                  </span>
                  <span className="text-[11px] text-slate-500">สำหรับมือถือ / iPad</span>
                </button>
              </div>

              {/* Selected Thumbnails Grid */}
              {images.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-300">
                    <span>รูปภาพที่เลือก ({images.length} รูป)</span>
                    <button
                      type="button"
                      disabled={isScanning}
                      onClick={() => setImages([])}
                      className="text-rose-400 hover:text-rose-300 cursor-pointer disabled:opacity-50"
                    >
                      ล้างรูปทั้งหมด
                    </button>
                  </div>
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                    {images.map((img) => (
                      <div
                        key={img.id}
                        className="relative group rounded-xl overflow-hidden border border-slate-800 bg-[#0B0F19] aspect-square"
                      >
                        <img
                          src={img.previewUrl}
                          alt={img.name}
                          className="w-full h-full object-cover"
                        />
                        <button
                          type="button"
                          disabled={isScanning}
                          onClick={() => handleRemoveImage(img.id)}
                          aria-label={`ลบรูป ${img.name}`}
                          className="absolute top-1.5 right-1.5 p-1 rounded-full bg-black/75 text-white hover:bg-rose-600 transition-colors cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Loading Indicator */}
              {isScanning && (
                <div className="flex items-center gap-3 p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs sm:text-sm text-emerald-300">
                  <Loader2 className="w-5 h-5 animate-spin shrink-0 text-emerald-400" />
                  <div>
                    <div className="font-semibold">
                      กำลังอ่านข้อมูลสลิปด้วย Gemini AI ({images.length} รูป)...
                    </div>
                    <div className="text-[11px] text-emerald-300/80">
                      กำลังตรวจสอบชื่อหุ้น จำนวนหุ้น ราคา/หุ้น ค่าธรรมเนียม และวันที่
                    </div>
                  </div>
                </div>
              )}
            </>
          ) : (
            /* Step 2: Editable Preview Table with Yellow Highlight on null cells */
            <div className="space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs">
                  {hasNullFields ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-300">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>ช่องสีเหลืองคือค่าที่ AI อ่านไม่ได้ (null) กรุณาตรวจสอบและกรอกให้ครบ</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>อ่านข้อมูลครบถ้วนแล้ว ตรวจสอบก่อนกด "บันทึกทั้งหมด"</span>
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={addEmptyRow}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-medium bg-[#0B0F19] border border-slate-700 hover:border-slate-600 text-slate-200 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>เพิ่มแถว</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRows(null);
                      setError(null);
                    }}
                    className="px-3 py-1.5 rounded-xl text-xs font-medium bg-[#0B0F19] border border-slate-700 hover:border-slate-600 text-slate-300 cursor-pointer"
                  >
                    เลือกรูปใหม่
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto border border-slate-800 rounded-xl bg-[#0B0F19]/60">
                <table className="w-full min-w-[780px] text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800 text-[11px] text-slate-400 font-medium bg-[#0B0F19]">
                      <th className="py-2.5 px-2.5">หุ้น (Symbol)</th>
                      <th className="py-2.5 px-2">ประเภท</th>
                      <th className="py-2.5 px-2">จำนวนหุ้น</th>
                      <th className="py-2.5 px-2">ราคา/หุ้น</th>
                      <th className="py-2.5 px-2">ค่าธรรมเนียม</th>
                      <th className="py-2.5 px-2">วันที่</th>
                      <th className="py-2.5 px-2">สกุลเงิน</th>
                      <th className="py-2.5 px-2 text-center">ลบ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {rows.map((row) => (
                      <tr key={row.id} className="hover:bg-slate-800/20">
                        <td className="p-2">
                          <input
                            type="text"
                            value={row.symbol ?? ''}
                            placeholder="null"
                            onChange={(e) =>
                              updateRowField(
                                row.id,
                                'symbol',
                                e.target.value.trim() ? e.target.value.toUpperCase() : null
                              )
                            }
                            className={`w-24 px-2.5 py-1.5 rounded-lg border text-xs font-num font-bold uppercase focus:outline-none ${
                              row.symbol === null ? nullCellClass : normalCellClass
                            }`}
                          />
                        </td>

                        <td className="p-2">
                          <select
                            value={row.side ?? ''}
                            onChange={(e) => {
                              const v = e.target.value;
                              updateRowField(
                                row.id,
                                'side',
                                v === 'BUY' || v === 'SELL' ? v : null
                              );
                            }}
                            className={`w-24 px-2 py-1.5 rounded-lg border text-xs font-num font-semibold focus:outline-none cursor-pointer ${
                              row.side === null
                                ? nullCellClass
                                : row.side === 'BUY'
                                  ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-400'
                                  : 'bg-rose-500/10 border-rose-500/40 text-rose-400'
                            }`}
                          >
                            <option value="">null</option>
                            <option value="BUY">BUY</option>
                            <option value="SELL">SELL</option>
                          </select>
                        </td>

                        <td className="p-2">
                          <input
                            type="number"
                            step="any"
                            min="0"
                            value={row.quantity ?? ''}
                            placeholder="null"
                            onChange={(e) => {
                              const val = e.target.value;
                              updateRowField(
                                row.id,
                                'quantity',
                                val === '' ? null : parseFloat(val)
                              );
                            }}
                            className={`w-28 px-2.5 py-1.5 rounded-lg border text-xs font-num text-right focus:outline-none ${
                              row.quantity === null || Number.isNaN(row.quantity)
                                ? nullCellClass
                                : normalCellClass
                            }`}
                          />
                        </td>

                        <td className="p-2">
                          <input
                            type="number"
                            step="any"
                            min="0"
                            value={row.price ?? ''}
                            placeholder="null"
                            onChange={(e) => {
                              const val = e.target.value;
                              updateRowField(
                                row.id,
                                'price',
                                val === '' ? null : parseFloat(val)
                              );
                            }}
                            className={`w-28 px-2.5 py-1.5 rounded-lg border text-xs font-num text-right focus:outline-none ${
                              row.price === null || Number.isNaN(row.price)
                                ? nullCellClass
                                : normalCellClass
                            }`}
                          />
                        </td>

                        <td className="p-2">
                          <input
                            type="number"
                            step="any"
                            min="0"
                            value={row.fee ?? ''}
                            placeholder="null"
                            onChange={(e) => {
                              const val = e.target.value;
                              updateRowField(
                                row.id,
                                'fee',
                                val === '' ? null : parseFloat(val)
                              );
                            }}
                            className={`w-24 px-2.5 py-1.5 rounded-lg border text-xs font-num text-right focus:outline-none ${
                              row.fee === null || Number.isNaN(row.fee)
                                ? nullCellClass
                                : normalCellClass
                            }`}
                          />
                        </td>

                        <td className="p-2">
                          <input
                            type="date"
                            value={row.date ?? ''}
                            onChange={(e) =>
                              updateRowField(
                                row.id,
                                'date',
                                e.target.value ? e.target.value : null
                              )
                            }
                            className={`w-36 px-2 py-1.5 rounded-lg border text-xs font-num focus:outline-none ${
                              row.date === null ? nullCellClass : normalCellClass
                            }`}
                          />
                        </td>

                        <td className="p-2">
                          <input
                            type="text"
                            value={row.currency ?? ''}
                            placeholder="null"
                            onChange={(e) =>
                              updateRowField(
                                row.id,
                                'currency',
                                e.target.value.trim() ? e.target.value.toUpperCase() : null
                              )
                            }
                            className={`w-20 px-2 py-1.5 rounded-lg border text-xs font-num text-center uppercase focus:outline-none ${
                              row.currency === null ? nullCellClass : normalCellClass
                            }`}
                          />
                        </td>

                        <td className="p-2 text-center">
                          <button
                            type="button"
                            onClick={() => removeRow(row.id)}
                            aria-label="ลบแถว"
                            className="p-1.5 rounded-lg text-rose-400 hover:bg-rose-500/15 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {error && (
            <div className="px-3.5 py-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-300">
              {error}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 px-5 py-4 border-t border-slate-800/80 shrink-0">
          <button
            type="button"
            onClick={handleClose}
            disabled={isScanning}
            className="px-4 py-2 rounded-xl text-xs sm:text-sm font-medium text-slate-300 bg-slate-800/80 hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
          >
            ยกเลิก
          </button>

          {!rows ? (
            <button
              type="button"
              onClick={handleScan}
              disabled={images.length === 0 || isScanning}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isScanning ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>กำลังวิเคราะห์...</span>
                </>
              ) : (
                <>
                  <ScanLine className="w-4 h-4" />
                  <span>สแกนสลิป ({images.length})</span>
                </>
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSaveAll}
              disabled={rows.length === 0}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-blue-600 hover:bg-blue-500 text-white transition-colors cursor-pointer disabled:opacity-50"
            >
              <span>บันทึกทั้งหมด ({rows.length} รายการ)</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

function useMemoCheckNulls(rows: ScannedSlipRow[] | null): boolean {
  if (!rows) return false;
  return rows.some(
    (r) =>
      r.symbol === null ||
      r.side === null ||
      r.quantity === null ||
      r.price === null ||
      r.fee === null ||
      r.date === null ||
      r.currency === null
  );
}
