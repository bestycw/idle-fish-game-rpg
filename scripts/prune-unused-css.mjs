/**
 * 找出并（可选）删除样式表里“所有类名都不再被源码引用”的规则。
 * 只报告：node scripts/prune-unused-css.mjs
 * 实际删除：node scripts/prune-unused-css.mjs --write
 *
 * 用 CSS 语法解析器逐条规则判断，不用正则切分，避免截断 @media 里的多行选择器。
 * 一条规则只要有一个类名仍被引用就整条保留；无类名的规则（标签、属性、@keyframes）一律保留。
 */
import { readFile, writeFile, readdir } from 'node:fs/promises';
import { resolve, dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const postcss = require(resolve(root, 'node_modules/.pnpm/postcss@8.5.19/node_modules/postcss'));
const webSrc = resolve(root, 'packages/web/src');
const write = process.argv.includes('--write');

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = await Promise.all(entries.map(entry => entry.isDirectory()
    ? walk(join(dir, entry.name)) : join(dir, entry.name)));
  return files.flat();
}

const all = await walk(webSrc);
const cssFiles = all.filter(file => file.endsWith('.css'));
const source = (await Promise.all(all
  .filter(file => /\.(ts|tsx|html)$/.test(file) && !/\.test\./.test(file))
  .map(file => readFile(file, 'utf8')))).join('\n');

// 模板串前缀（如 `stage-${tone}`）：以这些前缀开头的类名都视为可能被引用。
const dynamicPrefixes = [...source.matchAll(/`[^`\n]*\$\{/g)]
  .map(match => match[0].slice(1, -2))
  .filter(prefix => /[-_]$/.test(prefix) && /^[\w-]+$/.test(prefix));

const used = new Map();
function isUsed(name) {
  if (!used.has(name)) {
    const literal = new RegExp(`(^|[^\\w-])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^\\w-]|$)`, 'm').test(source);
    used.set(name, literal || dynamicPrefixes.some(prefix => name.startsWith(prefix) && name !== prefix));
  }
  return used.get(name);
}

function classesOf(selector) {
  // 去掉属性选择器和伪类参数里的内容，只取 .className
  return [...selector.replace(/\[[^\]]*\]/g, '').replace(/\([^)]*\)/g, '')
    .matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)].map(match => match[1]);
}

const report = [];
for (const file of cssFiles) {
  const before = await readFile(file, 'utf8');
  const tree = postcss.parse(before, { from: file });
  let removed = 0;
  const classes = [];
  tree.walkRules(rule => {
    if (rule.parent?.type === 'atrule' && /keyframes$/i.test(rule.parent.name)) return;
    if (rule.parent?.type === 'atrule' && rule.parent.name === 'custom-variant') return;
    const names = classesOf(rule.selector);
    if (names.length === 0 || names.some(isUsed)) return;
    removed++;
    classes.push(...names);
    rule.remove();
  });
  // 删空了的 @media / @layer 容器一并移除
  tree.walkAtRules(atRule => {
    if (atRule.nodes && atRule.nodes.length === 0 && atRule.params !== '') atRule.remove();
  });
  if (removed === 0) continue;
  const after = tree.toString();
  const rel = relative(root, file);
  report.push(`${rel}：${removed} 条规则，${new Set(classes).size} 个类名 → ${[...new Set(classes)].join(" ")}`);
  if (write) await writeFile(file, after);
}

console.log(report.length ? report.join('\n') : '没有可删除的规则');
console.log(write ? '已写入。' : '仅报告，未改动文件。');
