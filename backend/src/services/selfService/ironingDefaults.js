import prisma from '../../prismaClient.js';

export const DEFAULT_IRONING_METHODS = [
  { code: 'normal', name: '一般燙', extra_price: 0, is_popular: true, sort_order: 10, is_active: true },
  { code: 'bath_towel', name: '澡巾燙', extra_price: 0, is_popular: false, sort_order: 20, is_active: true },
  { code: 'towel', name: '毛巾燙', extra_price: 0, is_popular: false, sort_order: 30, is_active: true },
  { code: 'twill', name: '斜紋燙', extra_price: 0, is_popular: false, sort_order: 40, is_active: true },
  { code: 'waffle', name: '華格夫燙', extra_price: 0, is_popular: false, sort_order: 50, is_active: true },
  { code: 'checker', name: '方格布燙', extra_price: 0, is_popular: false, sort_order: 60, is_active: true },
  { code: 'glossy', name: '亮面燙', extra_price: 0, is_popular: true, sort_order: 70, is_active: true },
  { code: 'fine_glitter', name: '細閃', extra_price: 10, is_popular: false, sort_order: 80, is_active: true },
  { code: 'coarse_glitter', name: '粗閃', extra_price: 10, is_popular: false, sort_order: 90, is_active: true }
];

/**
 * Seed default 9 ironing methods only when IroningMethodOption table is empty.
 */
export async function ensureDefaultIroningMethods(client = prisma) {
  if (!client?.ironingMethodOption) return { seeded: 0 };
  const count = await client.ironingMethodOption.count();
  if (count > 0) return { seeded: 0 };

  let seeded = 0;
  for (const item of DEFAULT_IRONING_METHODS) {
    await client.ironingMethodOption.upsert({
      where: { code: item.code },
      update: {},
      create: item
    });
    seeded++;
  }
  console.log(`[Init] Seeded ${seeded} default IroningMethodOption items.`);
  return { seeded };
}
