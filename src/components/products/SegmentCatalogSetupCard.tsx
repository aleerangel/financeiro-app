'use client';

import { useState } from 'react';
import { Sparkles, Check, Plus, X } from 'lucide-react';
import { BusinessSegment, Product } from '@/types/database';
import { getSegmentConfig, SuggestedService } from '@/lib/business-presets';
import { saveSuggestedProductsBatch } from '@/lib/actions/products';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { numberToCurrencyInputString, parseCurrencyInputToNumber } from '@/lib/currency-mask';
import { invalidateClientCache } from '@/lib/client-cache';
import { toast } from 'sonner';

interface EditableSuggestedItem extends SuggestedService {
  selected: boolean;
  priceText: string;
}

interface SegmentCatalogSetupCardProps {
  segment: BusinessSegment;
  onApplied: (created: Product[]) => void;
  onSkip: () => void;
  onCreateCustom?: () => void;
}

export function SegmentCatalogSetupCard({
  segment,
  onApplied,
  onSkip,
  onCreateCustom,
}: SegmentCatalogSetupCardProps) {
  const segmentCfg = getSegmentConfig(segment);
  const [items, setItems] = useState<EditableSuggestedItem[]>(() =>
    segmentCfg.suggestedServices.map((s) => ({
      ...s,
      selected: true,
      priceText: numberToCurrencyInputString(s.default_price),
    }))
  );
  const [saving, setSaving] = useState(false);

  const selectedCount = items.filter((i) => i.selected && i.name.trim()).length;

  const toggleItem = (idx: number) => {
    setItems((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, selected: !item.selected } : item))
    );
  };

  const updateName = (idx: number, name: string) => {
    setItems((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, name } : item))
    );
  };

  const updatePrice = (idx: number, formatted: string) => {
    setItems((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, priceText: formatted } : item))
    );
  };

  const handleSaveSelected = async () => {
    const toCreate: SuggestedService[] = items
      .filter((i) => i.selected && i.name.trim().length > 0)
      .map((i) => ({
        name: i.name.trim(),
        type: i.type,
        default_price: parseCurrencyInputToNumber(i.priceText),
        icon: i.icon,
        color: i.color,
      }));

    if (toCreate.length === 0) {
      onSkip();
      return;
    }

    try {
      setSaving(true);
      const created = await saveSuggestedProductsBatch(toCreate);
      invalidateClientCache(['products']);
      toast.success(`${created.length} ${created.length === 1 ? 'item adicionado' : 'itens adicionados'} ao catálogo!`);
      onApplied(created);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao salvar catálogo inicial.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-4 sm:p-5 bg-[#0D121F] border border-[#FACC15]/30 rounded-2xl space-y-4 shadow-lg">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#FACC15]/15 border border-[#FACC15]/30 flex items-center justify-center text-[#FACC15] shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-sm font-bold text-[#F8FAFC]">
              Sugestões para {segmentCfg.label}
            </h4>
            <p className="text-xs text-[#94A3B8] mt-0.5 leading-snug">
              Escolha quais serviços quer manter, edite nomes/valores ou ignore para cadastrar do seu jeito.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onSkip}
          className="p-1.5 text-[#64748B] hover:text-[#F8FAFC] rounded-lg hover:bg-[#151D30] transition shrink-0"
          title="Ignorar sugestões"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="space-y-2">
        {items.map((item, idx) => (
          <div
            key={idx}
            className={`p-2.5 rounded-xl border transition flex items-center gap-2.5 ${
              item.selected
                ? 'bg-[#080B11] border-[#1E293B]'
                : 'bg-[#080B11]/40 border-[#1E293B]/50 opacity-50'
            }`}
          >
            <button
              type="button"
              onClick={() => toggleItem(idx)}
              className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition ${
                item.selected
                  ? 'bg-[#FACC15] border-[#FACC15] text-[#080B11]'
                  : 'bg-transparent border-[#334155] text-transparent'
              }`}
              aria-label={`Selecionar ${item.name}`}
            >
              <Check className="w-3.5 h-3.5 stroke-[3]" />
            </button>

            <input
              type="text"
              value={item.name}
              disabled={!item.selected}
              onChange={(e) => updateName(idx, e.target.value)}
              placeholder="Nome do serviço"
              className="flex-1 min-w-0 bg-transparent text-xs sm:text-sm font-semibold text-[#F8FAFC] placeholder-[#64748B] focus:outline-none border-b border-transparent focus:border-[#FACC15]/40 py-0.5"
            />

            <div className="w-24 sm:w-28 shrink-0">
              <CurrencyInput
                value={item.priceText}
                disabled={!item.selected}
                onChangeValue={(_, formatted) => updatePrice(idx, formatted)}
                placeholder="0,00"
                className="w-full px-2.5 py-1 rounded-lg bg-[#0D121F] border border-[#1E293B] text-xs font-bold text-emerald-400 text-right focus:outline-none focus:border-[#FACC15]/50 tabular-nums"
              />
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 pt-1">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onSkip}
            disabled={saving}
            className="px-3 py-2 text-xs font-semibold text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#151D30] rounded-xl transition"
          >
            Ignorar / Começar vazio
          </button>
          {onCreateCustom && (
            <button
              type="button"
              onClick={onCreateCustom}
              disabled={saving}
              className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-[#FACC15] hover:bg-[#FACC15]/10 rounded-xl transition"
            >
              <Plus className="w-3.5 h-3.5" />
              Criar personalizado
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={handleSaveSelected}
          disabled={saving || selectedCount === 0}
          className="px-4 py-2.5 bg-[#FACC15] hover:bg-[#FDE047] text-[#080B11] font-bold text-xs rounded-xl transition shadow-lg shadow-[#FACC15]/15 disabled:opacity-40"
        >
          {saving
            ? 'Salvando...'
            : `Manter ${selectedCount} ${selectedCount === 1 ? 'selecionado' : 'selecionados'}`}
        </button>
      </div>
    </div>
  );
}
