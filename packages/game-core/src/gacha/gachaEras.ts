import {
  RIVER_ERAS,
  riverEraForCircle,
  type RiverEra,
  CIRCLE_RIVER_ERA,
} from '../character/roster/circles.js';
import { getZhongtuEntry } from '../character/roster/zhongtuRoster.js';

export { RIVER_ERAS, CIRCLE_RIVER_ERA, riverEraForCircle, type RiverEra };

export function riverEraForTemplate(templateId: string): RiverEra {
  const entry = getZhongtuEntry(templateId);
  return riverEraForCircle(entry?.circleId ?? null);
}
