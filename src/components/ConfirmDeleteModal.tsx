import React from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { ComputedTransaction } from '../types/portfolio';
import { formatShares } from '../utils/format';

interface ConfirmDeleteModalProps {
  transaction: ComputedTransaction | null;
  onCancel: () => void;
  onConfirm: (id: string) => void;
}

export const ConfirmDeleteModal: React.FC<ConfirmDeleteModalProps> = ({
  transaction,
  onCancel,
  onConfirm,
}) => {
  if (!transaction) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-modal-title"
    >
      <div className="w-full max-w-md bg-[#131926] border border-slate-800 rounded-2xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800/80">
          <div className="flex items-center gap-2 text-rose-400">
            <AlertTriangle className="w-5 h-5" />
            <h3 id="delete-modal-title" className="text-base font-semibold text-white">
              ยืนยันการลบรายการซื้อขาย
            </h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="ปิด"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-sm text-slate-300">
            ต้องการลบรายการ <span className="font-semibold text-white">{transaction.type}</span> หุ้น{' '}
            <span className="font-semibold text-white">{transaction.ticker}</span> จำนวน{' '}
            <span className="font-num text-white">{formatShares(transaction.shares)}</span> หุ้น วันที่{' '}
            <span className="font-num text-white">{transaction.date}</span> ใช่หรือไม่?
          </p>
          <p className="text-xs text-slate-400">
            ระบบจะคำนวณต้นทุนเฉลี่ย (Weighted Average) และกำไรที่รับรู้แล้วของพอร์ตใหม่โดยอัตโนมัติ
          </p>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-2 rounded-xl text-xs sm:text-sm font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 cursor-pointer"
            >
              ยกเลิก
            </button>
            <button
              type="button"
              onClick={() => onConfirm(transaction.id)}
              className="px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-white bg-rose-600 hover:bg-rose-500 cursor-pointer"
            >
              ยืนยันการลบ
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
