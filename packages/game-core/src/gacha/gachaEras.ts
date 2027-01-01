import {
  RIVER_ERAS,
  riverEraForCircle,
  type RiverEra,
  CIRCLE_RIVER_ERA,
} from '../character/roster/circles.js';
import { getZhongtuEntry } from '../character/roster/zhongtuRoster.js';

export { RIVER_ERAS, CIRCLE_RIVER_ERA, riverEraForCircle, type RiverEra };

const TEMPLATE_RIVER_ERA_OVERRIDE: Record<string, RiverEra> = {
  libai: '唐宋',
  nieyinniang: '唐宋',
  hongxian: '唐宋',
  quyuan: '先秦',
};

export function riverEraForTemplate(templateId: string): RiverEra {
  if (TEMPLATE_RIVER_ERA_OVERRIDE[templateId]) return TEMPLATE_RIVER_ERA_OVERRIDE[templateId]!;
  const entry = getZhongtuEntry(templateId);
  return riverEraForCircle(entry?.circleId ?? null);
}
