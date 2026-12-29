import { readFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

// 检查编译后的静态依赖，避免将类型引用误报成运行时依赖。
const root = fileURLToPath(new URL('../packages/game-core/dist/',import.meta.url));
const visited = new Set();
const stack = [];
function visit(file) {
  const start = stack.indexOf(file);
  if (start >= 0) {
    console.error([...stack.slice(start),file].map(f=>relative(root,f)).join(' → '));
    process.exitCode = 1;
    return;
  }
  if (visited.has(file)) return;
  visited.add(file);
  stack.push(file);
  const source = ts.createSourceFile(file,readFileSync(file,'utf8'),ts.ScriptTarget.Latest);
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement)) continue;
    const specifier = statement.moduleSpecifier?.text;
    if (specifier?.startsWith('.') && specifier.endsWith('.js')) visit(resolve(dirname(file),specifier));
  }
  stack.pop();
}
visit(resolve(root,'index.js'));
console.log(`核心静态依赖：${visited.size} 个模块，${process.exitCode ? '发现循环' : '未发现循环'}。`);
