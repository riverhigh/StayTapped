import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { DEFAULT_PLANS, createSeedStore } from './seedData.ts';
import type { HospitalityStore } from '../src/shared/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'store.json');

export interface HospitalityRepository {
  backend: 'json-local' | 'supabase-ready';
  load(): HospitalityStore;
  save(data: HospitalityStore): void;
  reset(): HospitalityStore;
}

class LocalJsonRepository implements HospitalityRepository {
  backend = 'json-local' as const;

  load(): HospitalityStore {
    const seed = createSeedStore();
    try {
      if (fs.existsSync(STORE_PATH)) {
        const raw = fs.readFileSync(STORE_PATH, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<HospitalityStore>;
        if (parsed && Array.isArray(parsed.properties) && parsed.properties.length > 0) {
          const plans = Array.isArray(parsed.plans) && parsed.plans.length > 0
            ? parsed.plans
            : DEFAULT_PLANS.map((p) => ({ ...p, enabled_modules: [...p.enabled_modules] }));

          const properties = parsed.properties.map((p) => {
            const seedProp = seed.properties.find((sp) => sp.id === p.id) || seed.properties[0];
            const fallbackPlan = plans.find((pl) => pl.id === (p.plan_id || seedProp.plan_id)) || plans[0];
            return {
              ...seedProp,
              ...p,
              plan_id: p.plan_id || fallbackPlan.id,
              plan_tier: p.plan_tier || `${fallbackPlan.name} (₦${fallbackPlan.monthly_price.toLocaleString('en-NG')}/mo)`,
              subscription_status: p.subscription_status || 'active',
              enabled_modules: Array.isArray(p.enabled_modules) && p.enabled_modules.length > 0
                ? p.enabled_modules
                : [...fallbackPlan.enabled_modules],
              is_website_published: p.is_website_published !== undefined ? p.is_website_published : true,
              website_cms: p.website_cms || seedProp.website_cms,
            };
          });

          const staffUsers = (parsed.staff_users || []).map((s) => ({
            ...s,
            property_id: s.role === 'super_admin' ? null : s.property_id,
            email: s.email || `${s.full_name.toLowerCase().replace(/[^a-z0-9]+/g, '.')}@korastay.local`,
            password_hash: s.password_hash ?? null,
            created_at: s.created_at || new Date().toISOString(),
          }));

          // Guarantee platform super_admin account exists on upgraded stores
          if (!staffUsers.some((s) => s.role === 'super_admin')) {
            const superSeed = seed.staff_users.find((s) => s.role === 'super_admin');
            if (superSeed) staffUsers.unshift(superSeed);
          }

          return {
            ...seed,
            ...parsed,
            plans,
            properties,
            staff_users: staffUsers,
          } as HospitalityStore;
        }
      }
    } catch (err) {
      console.warn('Could not load store.json, initializing seed store:', err);
    }
    this.save(seed);
    return seed;
  }

  save(data: HospitalityStore): void {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      if (!STORE_PATH.startsWith(DATA_DIR + path.sep)) {
        throw new Error('Invalid store path');
      }
      fs.writeFileSync(STORE_PATH, JSON.stringify(data, null, 2), 'utf-8');
    } catch (err) {
      console.error('Failed to persist store.json:', err);
    }
  }

  reset(): HospitalityStore {
    const seed = createSeedStore();
    this.save(seed);
    return seed;
  }
}

export const repository: HospitalityRepository = new LocalJsonRepository();
