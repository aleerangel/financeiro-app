'use server';

import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';
import { Product, ProductType } from '@/types/database';
import {
  LEGACY_BARBERSHOP_DEFAULT_NAMES,
  SuggestedService,
} from '@/lib/business-presets';
import { getBusinessProfile } from '@/lib/actions/business-profile';

export interface ServiceProductInput {
  product_id: string;
  quantity: number;
}

export interface CreateProductInput {
  name: string;
  type?: ProductType;
  default_price: number;
  cost_price?: number;
  stock_quantity?: number | null;
  min_stock?: number | null;
  service_products?: ServiceProductInput[];
  icon?: string;
  color?: string;
}

export async function saveSuggestedProductsBatch(
  items: SuggestedService[]
): Promise<Product[]> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) throw new Error('Não autenticado');

  const validItems = items.filter((item) => item.name.trim().length > 0);
  if (validItems.length === 0) return [];

  const rows = validItems.map((s) => ({
    user_id: user.id,
    name: s.name.trim(),
    type: s.type || 'service',
    default_price: Math.max(0, Number(s.default_price) || 0),
    icon: s.icon || 'briefcase',
    color: s.color || '#3b82f6',
    active: true,
  }));

  const { data: inserted, error: insertError } = await supabase
    .from('products')
    .insert(rows)
    .select();

  if (insertError) {
    throw new Error(insertError.message || 'Erro ao salvar serviços sugeridos.');
  }

  revalidatePath('/produtos');
  revalidatePath('/vendas');
  revalidatePath('/dashboard');

  return (inserted as Product[]) || [];
}

export async function getProducts(includeInactive: boolean = false): Promise<Product[]> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) throw new Error('Não autenticado');

  let query = supabase
    .from('products')
    .select('*, service_products:service_products!service_products_service_id_fkey(*, product:products!service_products_product_id_fkey(id, name, cost_price, stock_quantity, min_stock))')
    .eq('user_id', user.id)
    .order('created_at', { ascending: true });

  if (!includeInactive) {
    query = query.eq('active', true);
  }

  let { data: products, error } = await query;

  // Fallback caso a tabela service_products ainda não exista no banco
  if (error) {
    let fallbackQuery = supabase
      .from('products')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: true });

    if (!includeInactive) {
      fallbackQuery = fallbackQuery.eq('active', true);
    }
    const fallbackRes = await fallbackQuery;
    products = fallbackRes.data;
    error = fallbackRes.error;
  }

  if (error) {
    console.error('Erro ao buscar produtos:', error);
    return [];
  }

  // Verifica o segmento configurado para evitar exibir serviços padrão de barbearia em outros segmentos
  const profile = await getBusinessProfile();
  const activeProducts = ((products as Product[]) || []).filter((p) => p.active !== false);

  // Migração automática para contas legadas: se mudou de barbearia para outro segmento
  // e os únicos itens ativos ainda são os 4 padrões legados (Corte, Barba, Sobrancelha, Bigode),
  // arquiva os legados para que o usuário escolha/edite os serviços do novo segmento.
  if (
    profile.segment !== 'barbearia' &&
    activeProducts.length > 0 &&
    activeProducts.every(
      (p) =>
        p.type === 'service' &&
        LEGACY_BARBERSHOP_DEFAULT_NAMES.includes(p.name)
    )
  ) {
    const legacyIds = activeProducts.map((p) => p.id);
    await supabase
      .from('products')
      .update({ active: false })
      .eq('user_id', user.id)
      .in('id', legacyIds);

    return includeInactive
      ? ((products as Product[]) || []).map((p) =>
          legacyIds.includes(p.id) ? { ...p, active: false } : p
        )
      : [];
  }

  return (products as Product[]) || [];
}

export async function createProduct(input: CreateProductInput) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) throw new Error('Não autenticado');

  const isPhysicalProduct = input.type === 'product';
  const basePayload = {
    user_id: user.id,
    name: input.name.trim(),
    type: input.type || 'service',
    default_price: Number(input.default_price) || 0,
    icon: input.icon || 'scissors',
    color: input.color || '#3b82f6',
    active: true,
  };

  const extendedPayload = {
    ...basePayload,
    cost_price: isPhysicalProduct ? Math.max(0, Number(input.cost_price || 0)) : 0,
    stock_quantity:
      isPhysicalProduct && input.stock_quantity !== null && input.stock_quantity !== undefined
        ? Math.round(Number(input.stock_quantity) || 0)
        : 0,
    min_stock:
      isPhysicalProduct && input.min_stock !== null && input.min_stock !== undefined
        ? Math.max(0, Math.round(Number(input.min_stock) || 0))
        : 0,
  };

  let { data, error } = await supabase
    .from('products')
    .insert(extendedPayload)
    .select()
    .single();

  if (error) {
    const fallback = await supabase
      .from('products')
      .insert(basePayload)
      .select()
      .single();
    data = fallback.data;
    error = fallback.error;
  }

  if (error) throw new Error(error.message);

  // Se for serviço e possuir peças vinculadas (service_products), persiste
  if (data && input.type === 'service' && input.service_products && input.service_products.length > 0) {
    const links = input.service_products
      .filter((sp) => sp.product_id && Number(sp.quantity) > 0)
      .map((sp) => ({
        user_id: user.id,
        service_id: data.id,
        product_id: sp.product_id,
        quantity: Number(sp.quantity),
      }));

    if (links.length > 0) {
      await supabase.from('service_products').insert(links);
    }
  }

  revalidatePath('/produtos');
  revalidatePath('/vendas');
  revalidatePath('/');
  return data;
}

export async function updateProduct(
  id: string,
  input: {
    name: string;
    type?: ProductType;
    default_price: number;
    cost_price?: number;
    stock_quantity?: number | null;
    min_stock?: number | null;
    service_products?: ServiceProductInput[];
    icon?: string;
    color?: string;
  }
) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) throw new Error('Não autenticado');

  const isPhysicalProduct = input.type === 'product';
  const basePayload = {
    name: input.name.trim(),
    type: input.type,
    default_price: Number(input.default_price) || 0,
    icon: input.icon,
    color: input.color,
  };

  const extendedPayload = {
    ...basePayload,
    cost_price: isPhysicalProduct ? Math.max(0, Number(input.cost_price || 0)) : 0,
    stock_quantity:
      isPhysicalProduct && input.stock_quantity !== null && input.stock_quantity !== undefined
        ? Math.round(Number(input.stock_quantity) || 0)
        : 0,
    min_stock:
      isPhysicalProduct && input.min_stock !== null && input.min_stock !== undefined
        ? Math.max(0, Math.round(Number(input.min_stock) || 0))
        : 0,
  };

  let { error } = await supabase
    .from('products')
    .update(extendedPayload)
    .eq('id', id)
    .eq('user_id', user.id);

  if (error) {
    const fallback = await supabase
      .from('products')
      .update(basePayload)
      .eq('id', id)
      .eq('user_id', user.id);
    error = fallback.error;
  }

  if (error) throw new Error(error.message);

  // Sincroniza peças vinculadas se for serviço
  if (input.type === 'service' && input.service_products !== undefined) {
    await supabase
      .from('service_products')
      .delete()
      .eq('service_id', id)
      .eq('user_id', user.id);

    const links = input.service_products
      .filter((sp) => sp.product_id && Number(sp.quantity) > 0)
      .map((sp) => ({
        user_id: user.id,
        service_id: id,
        product_id: sp.product_id,
        quantity: Number(sp.quantity),
      }));

    if (links.length > 0) {
      await supabase.from('service_products').insert(links);
    }
  } else if (input.type === 'product') {
    await supabase
      .from('service_products')
      .delete()
      .eq('service_id', id)
      .eq('user_id', user.id);
  }

  revalidatePath('/produtos');
  revalidatePath('/vendas');
  revalidatePath('/');
}

export async function toggleProductActive(id: string, active: boolean) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) throw new Error('Não autenticado');

  const { error } = await supabase
    .from('products')
    .update({ active })
    .eq('id', id)
    .eq('user_id', user.id);

  if (error) throw new Error(error.message);

  revalidatePath('/produtos');
  revalidatePath('/vendas');
}

export async function deleteProduct(id: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) throw new Error('Não autenticado');

  const { error } = await supabase
    .from('products')
    .delete()
    .eq('id', id)
    .eq('user_id', user.id);

  if (error) throw new Error(error.message);

  revalidatePath('/produtos');
  revalidatePath('/vendas');
}

