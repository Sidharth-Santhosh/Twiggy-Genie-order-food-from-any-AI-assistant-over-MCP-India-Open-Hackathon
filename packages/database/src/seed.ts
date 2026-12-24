import fs from 'node:fs';
import path from 'node:path';
import { normalizeAllergens, normalizeCity, type Dish, type Restaurant } from '@twiggy/shared';
import type { DatabaseClient } from './client.js';
import { runMigrations } from './migrate.js';

interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description?: string;
  lat: number | string;
  lng: number | string;
  rating: number | string;
  open_hours?: string;
  is_open: boolean | string;
  price_band: number | string;
}

interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type?: string;
  jain_friendly: boolean | string;
  spice_level: number | string;
  allergens?: string[] | string;
  price: number | string;
  prep_minutes: number | string;
  rating: number | string;
}

function coerceBoolean(value: boolean | string | undefined, fallback: boolean): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const lower = value.trim().toLowerCase();
    if (lower === 'true' || lower === '1' || lower === 'yes') return true;
    if (lower === 'false' || lower === '0' || lower === 'no') return false;
  }
  return fallback;
}

function coerceVegType(raw?: string): 'veg' | 'egg' | 'nonveg' {
  const val = (raw ?? '').trim().toLowerCase();
  if (val === 'veg' || val === 'egg' || val === 'nonveg') return val;
  return 'veg';
}

export function loadDatasetFromDir(datasetDir: string): {
  restaurants: Restaurant[];
  dishes: Dish[];
} {
  const restaurantsPath = path.join(datasetDir, 'restaurants.json');
  const dishesPath = path.join(datasetDir, 'dishes.json');

  if (!fs.existsSync(restaurantsPath) || !fs.existsSync(dishesPath)) {
    throw new Error(`Dataset files not found in ${datasetDir}`);
  }

  const rawRestaurants = JSON.parse(fs.readFileSync(restaurantsPath, 'utf8')) as RawRestaurant[];
  const rawDishes = JSON.parse(fs.readFileSync(dishesPath, 'utf8')) as RawDish[];

  const restaurants: Restaurant[] = rawRestaurants.map((r) => ({
    id: String(r.id).trim(),
    name: String(r.name).trim(),
    city: normalizeCity(r.city),
    cuisine: String(r.cuisine || 'Indian').trim(),
    description: String(r.description ?? '').trim(),
    lat: Number(r.lat),
    lng: Number(r.lng),
    rating: Number.isFinite(Number(r.rating)) ? Number(r.rating) : 4.0,
    open_hours: String(r.open_hours || '10:00-23:00').trim(),
    is_open: coerceBoolean(r.is_open, true),
    price_band: Math.min(4, Math.max(1, Number(r.price_band) || 2)),
  }));

  const dishes: Dish[] = rawDishes.map((d) => {
    const rawAllergens = Array.isArray(d.allergens)
      ? d.allergens
      : typeof d.allergens === 'string'
        ? d.allergens.split(';').filter(Boolean)
        : [];
    return {
      id: String(d.id).trim(),
      restaurant_id: String(d.restaurant_id).trim(),
      name: String(d.name).trim(),
      veg_type: coerceVegType(d.veg_type),
      jain_friendly: coerceBoolean(d.jain_friendly, false),
      spice_level: Math.min(5, Math.max(0, Number(d.spice_level) || 0)),
      allergens: normalizeAllergens(rawAllergens),
      price: Math.max(1, Math.round(Number(d.price) || 100)),
      prep_minutes: Math.max(5, Math.round(Number(d.prep_minutes) || 15)),
      rating: Number.isFinite(Number(d.rating)) ? Number(d.rating) : 4.0,
    };
  });

  return { restaurants, dishes };
}

export async function importDataset(
  db: DatabaseClient,
  datasetDir = path.resolve(process.cwd(), 'data/twiggy_genie_v1')
): Promise<{ restaurantCount: number; dishCount: number }> {
  await runMigrations(db);
  const { restaurants, dishes } = loadDatasetFromDir(datasetDir);

  await db.withTransaction(async (tx) => {
    for (const r of restaurants) {
      await tx.query(
        `INSERT INTO restaurants (id, name, city, cuisine, description, lat, lng, rating, open_hours, is_open, price_band)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name,
           city = EXCLUDED.city,
           cuisine = EXCLUDED.cuisine,
           description = EXCLUDED.description,
           lat = EXCLUDED.lat,
           lng = EXCLUDED.lng,
           rating = EXCLUDED.rating,
           open_hours = EXCLUDED.open_hours,
           is_open = EXCLUDED.is_open,
           price_band = EXCLUDED.price_band`,
        [
          r.id,
          r.name,
          r.city,
          r.cuisine,
          r.description,
          r.lat,
          r.lng,
          r.rating,
          r.open_hours,
          r.is_open,
          r.price_band,
        ]
      );
    }

    const chunkSize = 100;
    for (let i = 0; i < dishes.length; i += chunkSize) {
      const chunk = dishes.slice(i, i + chunkSize);
      const values: unknown[] = [];
      const placeholders: string[] = [];

      chunk.forEach((d, idx) => {
        const base = idx * 10;
        placeholders.push(
          `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7}, $${base + 8}, $${base + 9}, $${base + 10})`
        );
        values.push(
          d.id,
          d.restaurant_id,
          d.name,
          d.veg_type,
          d.jain_friendly,
          d.spice_level,
          d.allergens,
          d.price,
          d.prep_minutes,
          d.rating
        );
      });

      await tx.query(
        `INSERT INTO dishes (id, restaurant_id, name, veg_type, jain_friendly, spice_level, allergens, price, prep_minutes, rating)
         VALUES ${placeholders.join(', ')}
         ON CONFLICT (id) DO UPDATE SET
           restaurant_id = EXCLUDED.restaurant_id,
           name = EXCLUDED.name,
           veg_type = EXCLUDED.veg_type,
           jain_friendly = EXCLUDED.jain_friendly,
           spice_level = EXCLUDED.spice_level,
           allergens = EXCLUDED.allergens,
           price = EXCLUDED.price,
           prep_minutes = EXCLUDED.prep_minutes,
           rating = EXCLUDED.rating`,
        values
      );
    }
  });

  const rCount = await db.query<{ count: string | number }>('SELECT COUNT(*) AS count FROM restaurants');
  const dCount = await db.query<{ count: string | number }>('SELECT COUNT(*) AS count FROM dishes');

  return {
    restaurantCount: Number(rCount.rows[0]?.count ?? 0),
    dishCount: Number(dCount.rows[0]?.count ?? 0),
  };
}
