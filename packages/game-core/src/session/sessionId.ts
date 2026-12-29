type SessionIdCrypto = Pick<Crypto, 'getRandomValues'> & Partial<Pick<Crypto, 'randomUUID'>>;

let fallbackSequence = 0;

/** randomUUID 在局域网 HTTP 等非安全上下文中可能不存在；会话 ID 不应因此阻断开战。 */
export function createSessionId(
  cryptoSource: SessionIdCrypto | null = globalThis.crypto,
): string {
  try {
    const id = cryptoSource?.randomUUID?.();
    if (id) return id;
  } catch {
    // 受限浏览器实现可能暴露 API 但调用失败，继续使用兼容路径。
  }

  const bytes = new Uint8Array(16);
  try {
    if (cryptoSource?.getRandomValues) cryptoSource.getRandomValues(bytes);
    else throw new Error('Secure random values are unavailable');
  } catch {
    fallbackSequence += 1;
    const entropy = `${Date.now().toString(36)}${fallbackSequence.toString(36)}${Math.random()
      .toString(36)
      .slice(2)}`;
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = entropy.charCodeAt(index % entropy.length) & 0xff;
    }
  }

  return `battle-${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')}`;
}
