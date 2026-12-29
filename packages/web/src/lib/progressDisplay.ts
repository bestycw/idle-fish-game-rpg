/** 引擎仍保留章节字段兼容存档；玩家界面统一为阶段与目标。 */
export function progressDisplay(value: string): string {
  return value
    .replace(/第([一二三四五六七八九十\d]+)章/g, '阶段 $1')
    .replace(/节点/g, '目标')
    .replace(/本章/g, '本阶段')
    .replace(/章节/g, '阶段')
    .replace(/章首通/g, '阶段完成奖励')
    .replace(/卷一/g, '当前路线');
}
