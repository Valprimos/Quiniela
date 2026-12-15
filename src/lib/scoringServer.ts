import { db } from './db';
import { DEFAULT_SCORING, normalizeScoring, type ScoringConfig } from './scoringConfig';

// Puntos que ha definido cada pandilla (tabla scoring_settings, migración 15). Si la pandilla no ha cambiado nada,
// o la tabla aún no existe, se devuelven los de siempre: así la app funciona igual antes y después de la migración.
// Se guarda unos segundos en memoria para no sumar una consulta a cada petición.
const TTL_MS = 15_000;
const cache = new Map<string, { at: number; scoring: ScoringConfig }>();

export async function getScoring(groupId: string): Promise<ScoringConfig> {
  const hit = cache.get(groupId);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.scoring;
  const { data, error } = await db().from('scoring_settings').select('config').eq('group_id', groupId).maybeSingle();
  // Sin tabla (error) o sin fila: los de siempre. En caso de error no se guarda en caché para reintentarlo pronto.
  const scoring = error || !data ? DEFAULT_SCORING : normalizeScoring(data.config);
  if (!error) cache.set(groupId, { at: Date.now(), scoring });
  return scoring;
}

// Los puntos de todas las pandillas (para archivar la clasificación final de cada una con sus propias reglas)
export async function getScoringByGroup(): Promise<Map<string, ScoringConfig>> {
  const { data, error } = await db().from('scoring_settings').select('group_id,config');
  const out = new Map<string, ScoringConfig>();
  if (error) return out;
  for (const r of data ?? []) out.set(r.group_id as string, normalizeScoring(r.config));
  return out;
}

export async function saveScoring(groupId: string, scoring: ScoringConfig): Promise<{ ok: true } | { ok: false; error: string }> {
  const { error } = await db()
    .from('scoring_settings')
    .upsert({ group_id: groupId, config: scoring, updated_at: new Date().toISOString() }, { onConflict: 'group_id' });
  if (error) return { ok: false, error: 'No se pudo guardar. ¿Has ejecutado la migración 15 en Supabase?' };
  cache.set(groupId, { at: Date.now(), scoring });
  return { ok: true };
}
