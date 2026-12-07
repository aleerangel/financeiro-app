'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import { Plus, Package, MoreVertical, Pencil, Trash2 } from 'lucide-react';
import { Product } from '@/types/database';
import { toggleProductActive, deleteProduct } from '@/lib/actions/products';
import { formatCurrency } from '@/lib/utils';
import { toast } from 'sonner';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { useBusinessProfile } from '@/context/BusinessProfileContext';
import { SegmentIcon } from '@/components/ui/SegmentIcon';
import { SegmentCatalogSetupCard } from './SegmentCatalogSetupCard';

const ProductModal = dynamic(
  () => import('./ProductModal').then((m) => m.ProductModal),
  { ssr: false }
);

interface ProductsListProps {
  initialProducts: Product[];
}

export function ProductsList({ initialProducts }: ProductsListProps) {
  const { profile } = useBusinessProfile();
  const { confirm } = useConfirm();
  const [products, setProducts] = useState<Product[]>(initialProducts);
  const [modalOpen, setModalOpen] = useState(false);
  const [productToEdit, setProductToEdit] = useState<Product | null>(null);
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [dismissedSetup, setDismissedSetup] = useState(false);

  const activeProductsCount = products.filter((p) => p.active).length;

  const handleToggle = async (prod: Product) => {
    try {
      setActionLoadingId(prod.id);
      await toggleProductActive(prod.id, !prod.active);
      setProducts((prev) =>
        prev.map((p) => (p.id === prod.id ? { ...p, active: !p.active } : p))
      );
      toast.success(
        !prod.active
          ? `"${prod.name}" ativado com sucesso!`
          : `"${prod.name}" desativado do catálogo!`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao alterar status');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleDelete = async (id: string, name: string) => {
    const ok = await confirm({
      title: 'Excluir Item',
      description: `Tem certeza que deseja excluir "${name}" do catálogo?`,
      confirmLabel: 'Excluir Item',
      variant: 'danger',
    });

    if (ok) {
      try {
        setActionLoadingId(id);
        await deleteProduct(id);
        setProducts((prev) => prev.filter((p) => p.id !== id));
        toast.success(`"${name}" excluído com sucesso!`);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Erro ao excluir');
      } finally {
        setActionLoadingId(null);
      }
    }
  };

  return (
    <div className="space-y-6">
      {/* Topo com Resumo e Botão */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 bg-[#0D121F] border border-[#1E293B] rounded-2xl">
        <div>
          <span className="text-xs uppercase tracking-wider text-[#94A3B8] font-semibold">
            Catálogo de Serviços &amp; Produtos
          </span>
          <h2 className="text-2xl font-bold text-[#F8FAFC] mt-1">
            {products.filter((p) => p.active).length} itens ativos
          </h2>
        </div>

        <button
          onClick={() => {
            setProductToEdit(null);
            setModalOpen(true);
          }}
          className="flex items-center justify-center gap-2 px-4 py-2.5 bg-[#FACC15] hover:bg-[#FDE047] text-[#080B11] font-bold text-sm rounded-xl transition shadow-lg shadow-[#FACC15]/20 cursor-pointer"
        >
          <Plus className="w-4 h-4 stroke-[3]" />
          Novo Item
        </button>
      </div>

      {/* Sugestões iniciais para novos usuários ou contas migradas sem catálogo ativo */}
      {activeProductsCount === 0 && !dismissedSetup && (
        <SegmentCatalogSetupCard
          segment={profile.segment}
          onApplied={(created) => setProducts((prev) => [...prev, ...created])}
          onSkip={() => setDismissedSetup(true)}
          onCreateCustom={() => {
            setProductToEdit(null);
            setModalOpen(true);
          }}
        />
      )}

      {/* Grid de Itens */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {products.map((prod) => {
          const isService = prod.type === 'service';

          return (
            <div
              key={prod.id}
              className={`p-5 bg-[#0D121F] border border-[#1E293B] rounded-2xl flex flex-col justify-between space-y-4 hover:border-[#FACC15]/40 transition ${
                !prod.active ? 'opacity-50' : ''
              }`}
            >
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div
                    className="w-10 h-10 rounded-xl flex items-center justify-center text-[#F8FAFC] shadow-md shrink-0"
                    style={{ backgroundColor: prod.color || '#3b82f6' }}
                  >
                    {isService ? (
                      <SegmentIcon segment={profile.segment} className="w-5 h-5" />
                    ) : (
                      <Package className="w-5 h-5" />
                    )}
                  </div>
                  <div>
                    <h3 className="font-bold text-[#F8FAFC] text-sm">{prod.name}</h3>
                    <span className="text-[10px] text-[#94A3B8] block mt-0.5">
                      {isService ? 'Serviço' : 'Produto Físico'}
                    </span>
                  </div>
                </div>

                <div className="relative">
                  <button
                    onClick={() => setActiveMenuId(activeMenuId === prod.id ? null : prod.id)}
                    className="p-1.5 text-[#94A3B8] hover:text-[#F8FAFC] rounded-lg hover:bg-[#151D30] transition cursor-pointer"
                  >
                    <MoreVertical className="w-4 h-4" />
                  </button>

                  {activeMenuId === prod.id && (
                    <div className="absolute right-0 top-8 z-20 w-32 bg-[#0D121F] border border-[#1E293B] rounded-xl py-1 shadow-xl text-xs">
                      <button
                        onClick={() => {
                          setProductToEdit(prod);
                          setModalOpen(true);
                          setActiveMenuId(null);
                        }}
                        className="w-full px-3 py-2 text-left text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#151D30] flex items-center gap-2 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        Editar
                      </button>
                      <button
                        onClick={() => handleToggle(prod)}
                        className="w-full px-3 py-2 text-left text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#151D30] flex items-center gap-2 cursor-pointer"
                      >
                        {prod.active ? 'Pausar' : 'Ativar'}
                      </button>
                      <button
                        onClick={() => handleDelete(prod.id, prod.name)}
                        disabled={actionLoadingId === prod.id}
                        className="w-full px-3 py-2 text-left text-rose-400 hover:bg-[#151D30] flex items-center gap-2 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Excluir
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-2 border-t border-[#1E293B]/80 pt-3">
                <div className="flex items-baseline justify-between">
                  <span className="text-xs text-[#94A3B8]">Preço Padrão</span>
                  <span className="text-lg font-bold text-emerald-400 tabular-nums">
                    {formatCurrency(Number(prod.default_price))}
                  </span>
                </div>

                {!isService && (
                  <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-[#94A3B8]">
                    {Number(prod.cost_price || 0) > 0 && (
                      <span className="tabular-nums">Custo: {formatCurrency(Number(prod.cost_price))}</span>
                    )}
                    {(Number(prod.stock_quantity || 0) > 0 || Number(prod.min_stock || 0) > 0) && (
                      <span
                        className={`px-2 py-0.5 rounded-full font-semibold ${
                          Number(prod.min_stock || 0) > 0 &&
                          Number(prod.stock_quantity || 0) <= Number(prod.min_stock)
                            ? 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                            : 'bg-[#080B11] border border-[#1E293B] text-[#94A3B8]'
                        }`}
                      >
                        Estoque: {prod.stock_quantity ?? 0}
                        {Number(prod.min_stock || 0) > 0 &&
                        Number(prod.stock_quantity || 0) <= Number(prod.min_stock)
                          ? ' (Baixo)'
                          : ''}
                      </span>
                    )}
                  </div>
                )}

                {isService && prod.service_products && prod.service_products.length > 0 && (
                  <div className="text-[11px] text-[#94A3B8] flex flex-wrap gap-1">
                    {prod.service_products.map((sp) => (
                      <span
                        key={sp.id || sp.product_id}
                        className="px-2 py-0.5 rounded-md bg-[#080B11] text-[#F8FAFC] border border-[#1E293B]"
                      >
                        {sp.quantity}x {sp.product?.name || 'Peça inclusa'}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <ProductModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        productToEdit={productToEdit}
        availableProducts={products}
        onSuccess={() => window.location.reload()}
      />
    </div>
  );
}

