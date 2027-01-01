import { useState } from 'react';

const DEFAULT_DISPLAY_HERO_NAME = '云行者';

export function PrologueHeroNameStep({
  initialName = '',
  onContinue,
}: {
  initialName?: string;
  onContinue: (name: string) => void;
}) {
  const [name, setName] = useState(initialName);

  return (
    <div className="mx-auto my-auto flex w-full max-w-md flex-col space-y-5 py-6">
      <div className="space-y-2 text-center">
        <span className="vermilion-seal mx-auto h-10 w-10 rounded-lg text-base" aria-hidden="true">
          锚
        </span>
        <h2 className="font-display text-2xl font-bold tracking-[0.08em] text-amber-100 sm:text-3xl">
          裂隙里，名字是锚点
        </h2>
        <p className="text-balance text-sm leading-relaxed text-stone-200/90">
          写下你在山海劫域的道号——工位花名册照旧，这里随你起名。
        </p>
      </div>
      <label className="block space-y-1.5">
        <span className="block font-mono text-[11px] text-amber-200/85">修士道号 · 最多 12 字</span>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={DEFAULT_DISPLAY_HERO_NAME}
          maxLength={12}
          className="w-full rounded-xl border border-amber-400/40 bg-[#0d1820]/90 px-3.5 py-3 text-center font-display text-lg text-stone-100 placeholder:text-stone-400 outline-none ring-amber-400/45 focus:border-amber-300 focus:ring-2"
          autoComplete="nickname"
        />
      </label>
      <button
        type="button"
        onClick={() => onContinue(name.trim() || DEFAULT_DISPLAY_HERO_NAME)}
        className="btn-seal prologue-continue-in w-full py-3.5 text-sm sm:text-base"
      >
        提剑入界 · 开启仙途 →
      </button>
    </div>
  );
}
