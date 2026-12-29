import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSessionId } from './sessionId.js';

test('安全上下文优先使用原生 UUID', () => {
  assert.equal(createSessionId({
    randomUUID: () => '00000000-0000-4000-8000-000000000001',
    getRandomValues: <T extends ArrayBufferView>(array: T) => array,
  }), '00000000-0000-4000-8000-000000000001');
});

test('非安全上下文没有 randomUUID 时仍可生成不同的战斗会话 ID', () => {
  const first = createSessionId(null);
  const second = createSessionId(null);

  assert.match(first, /^battle-[0-9a-f]{32}$/);
  assert.match(second, /^battle-[0-9a-f]{32}$/);
  assert.notEqual(first, second);
});

test('非安全上下文可使用仍然可用的 getRandomValues', () => {
  let value = 0;
  const source = {
    getRandomValues: <T extends ArrayBufferView>(array: T) => {
      new Uint8Array(array.buffer, array.byteOffset, array.byteLength).fill(++value);
      return array;
    },
  };

  assert.equal(createSessionId(source), `battle-${'01'.repeat(16)}`);
  assert.equal(createSessionId(source), `battle-${'02'.repeat(16)}`);
});

test('randomUUID 调用失败时回退到可用的随机字节', () => {
  const id = createSessionId({
    randomUUID: () => {
      throw new Error('unavailable in this context');
    },
    getRandomValues: <T extends ArrayBufferView>(array: T) => {
      new Uint8Array(array.buffer, array.byteOffset, array.byteLength).fill(7);
      return array;
    },
  });

  assert.equal(id, `battle-${'07'.repeat(16)}`);
});
