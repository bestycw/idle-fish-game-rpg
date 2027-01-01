export function PrologueGeneratingPlot({ heroName }: { heroName: string }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 py-8">
      <div className="h-10 w-10 animate-pulse rounded-full border-2 border-amber-400/50 border-t-amber-200" />
      <p className="font-display text-base text-amber-100">正在踏入双界山海…</p>
      <p className="max-w-xs text-center font-sans text-xs leading-relaxed text-stone-300">
        道号【{heroName}】已铭入玉简，即将开启双界之旅
      </p>
    </div>
  );
}
