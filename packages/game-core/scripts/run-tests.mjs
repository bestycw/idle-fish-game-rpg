import { readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { spawnSync } from 'node:child_process';

function discover(folder) {
  return readdirSync(folder, { withFileTypes: true }).flatMap(entry => {
    const path = join(folder, entry.name);
    return entry.isDirectory() ? discover(path) : entry.name.endsWith('.test.ts') ? [path] : [];
  });
}
// tsc不会删除已移除源码的旧产物；只执行当前源码对应的测试。
const tests = discover('src').map(path => join('dist', relative('src', path)).replace(/\.ts$/, '.js')).sort();
if (!tests.length) throw new Error('没有找到编译后的测试，拒绝将空测试集视为通过。');
console.log(`发现 ${tests.length} 个核心测试文件。`);
const result = spawnSync(process.execPath, ['--test', ...tests], { stdio: 'inherit' });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
