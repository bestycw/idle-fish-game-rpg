import { useState } from 'react';
import type { ExpeditionRealmId, NatalArtifactForm } from '@moyu/game-core';
import { cn } from '@/lib/utils';

const ARTIFACT_INK_SLUGS: Record<NatalArtifactForm, string> = {
  sword: 'artifact-sword',
  cauldron: 'artifact-cauldron',
  mirror: 'artifact-mirror',
  seal: 'artifact-seal',
};

const REALM_INK_SLUGS: Record<ExpeditionRealmId, string> = {
  realm_shield_corridor: 'realm-shield-corridor',
  realm_oil_cavern: 'realm-oil-cavern',
  realm_raven_cliff: 'realm-raven-cliff',
  realm_blood_tomb: 'realm-blood-tomb',
  realm_mirror_realm: 'realm-mirror-realm',
  realm_void_abyss: 'realm-void-abyss',
};

/** 全核心池玄墨鎏金古籍水墨人物/名宿肖像映射（36 位核心道友 100% 全覆盖，其余名宿自动平滑回退古典篆印字格） */
const PORTRAIT_INK_SLUGS: Record<string, string> = {
  hero: 'portrait-hero',
  quyuan: 'portrait-quyuan',
  zhangfei: 'portrait-zhangfei',
  zhaoyun: 'portrait-zhaoyun',
  huatuo: 'portrait-huatuo',
  guanyu: 'portrait-guanyu',
  machao: 'portrait-machao',
  huangzhong: 'portrait-huangzhong',
  xushu: 'portrait-xushu',
  zhouyu: 'portrait-zhouyu',
  xuchu: 'portrait-xuchu',
  honghaier: 'portrait-honghaier',
  bajie: 'portrait-bajie',
  hexiangu: 'portrait-hexiangu',
  mozi: 'portrait-mozi',
  wukong: 'portrait-wukong',
  lvbu: 'portrait-lvbu',
  zhuge: 'portrait-zhuge',
  liubei: 'portrait-liubei',
  nezha: 'portrait-nezha',
  daji: 'portrait-daji',
  yuefei: 'portrait-yuefei',
  xiangyu: 'portrait-xiangyu',
  houyi: 'portrait-houyi',
  yangjian: 'portrait-yangjian',
  change: 'portrait-change',
  xishi: 'portrait-xishi',
  sunbin: 'portrait-sunbin',
  pangtong: 'portrait-pangtong',
  dianwei: 'portrait-dianwei',
  baigujing: 'portrait-baigujing',
  niumowang: 'portrait-niumowang',
  tangseng: 'portrait-tangseng',
  tieshan: 'portrait-tieshan',
  jiangziya: 'portrait-jiangziya',
  nuwa: 'portrait-nuwa',
  // 名宿法相与同源人物联动映射
  aspect_libai: 'portrait-libai',
  libai: 'portrait-libai',
  aspect_hanxin: 'portrait-hanxin',
  hanxin: 'portrait-hanxin',
  aspect_caocao: 'portrait-caocao',
  caocao: 'portrait-caocao',
  aspect_wukong: 'portrait-wukong',
  aspect_lvbu: 'portrait-lvbu',
  aspect_zhuge: 'portrait-zhuge',
  aspect_xiangyu: 'portrait-xiangyu',
  aspect_yuefei: 'portrait-yuefei',
  aspect_jiangziya: 'portrait-jiangziya',
  aspect_sunbin: 'portrait-sunbin',
  aspect_nuwa: 'portrait-nuwa',
  aspect_yangjian: 'portrait-yangjian',
  aspect_nezha: 'portrait-nezha',
  aspect_houyi: 'portrait-houyi',
  aspect_daji: 'portrait-daji',
  aspect_mozi: 'portrait-mozi',
  aspect_zhouyu: 'portrait-zhouyu',
  aspect_change: 'portrait-change',
  aspect_guanyu: 'portrait-guanyu',
  aspect_zhaoyun: 'portrait-zhaoyun',
  aspect_huatuo: 'portrait-huatuo',
  aspect_quyuan: 'portrait-quyuan',
};

export function hasInkPortrait(id: string | undefined): boolean {
  return Boolean(id && PORTRAIT_INK_SLUGS[id]);
}

function inkAssetUrl(slug: string): string {
  return `${import.meta.env.BASE_URL}art/ink/${slug}.webp`;
}

const preloadedPortraitUrls = new Set<string>();

/** 预热战斗/阵容水墨立绘到浏览器缓存，彻底杜绝首战开场首帧纯黑空框闪烁 */
export function preloadInkPortraits(ids: readonly string[]): void {
  if (typeof window === 'undefined' || typeof Image === 'undefined') return;
  for (const id of ids) {
    const slug = PORTRAIT_INK_SLUGS[id];
    if (!slug) continue;
    const url = inkAssetUrl(slug);
    if (preloadedPortraitUrls.has(url)) continue;
    preloadedPortraitUrls.add(url);
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
  }
}

/** 角色 / 名宿法相水墨肖像框（加载完成前常驻古典单字篆印衬底，彻底消除黑框闪烁） */
export function InkPortrait({
  id,
  fallbackGlyph,
  alt = '',
  className = 'h-9 w-9',
  glyphClassName = 'text-base',
  highlight = false,
  transparentFallback = false,
}: {
  id?: string;
  fallbackGlyph: string;
  alt?: string;
  className?: string;
  glyphClassName?: string;
  highlight?: boolean;
  transparentFallback?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const slug = id ? PORTRAIT_INK_SLUGS[id] : undefined;

  if (!slug || failed) {
    if (transparentFallback) {
      return (
        <span
          className={cn(
            'relative flex shrink-0 items-center justify-center overflow-hidden rounded-md bg-transparent font-display transition',
            glyphClassName,
            className,
          )}
          aria-hidden={alt ? undefined : 'true'}
        >
          {/* 玄墨古籍祥云八角纹章底纹（无独立立绘角色亦具藏品仪式感） */}
          <svg
            viewBox="0 0 120 120"
            className="pointer-events-none absolute inset-0 h-full w-full opacity-80"
            aria-hidden="true"
          >
            <defs>
              <radialGradient id={highlight ? 'ink-med-gold' : 'ink-med-jade'} cx="50%" cy="46%" r="52%">
                <stop
                  offset="0%"
                  stopColor={highlight ? 'rgba(251,191,36,0.34)' : 'rgba(148,197,188,0.22)'}
                />
                <stop offset="68%" stopColor="rgba(16,28,34,0.18)" />
                <stop offset="100%" stopColor="transparent" />
              </radialGradient>
            </defs>
            <rect width="120" height="120" fill={`url(#${highlight ? 'ink-med-gold' : 'ink-med-jade'})`} />
            <circle
              cx="60"
              cy="60"
              r="43"
              fill="none"
              stroke={highlight ? 'rgba(252,211,77,0.48)' : 'rgba(226,232,240,0.24)'}
              strokeWidth="1"
              strokeDasharray="4 3"
            />
            <polygon
              points="60,12 94,26 108,60 94,94 60,108 26,94 12,60 26,26"
              fill="none"
              stroke={highlight ? 'rgba(245,158,11,0.36)' : 'rgba(226,232,240,0.16)'}
              strokeWidth="0.9"
            />
            <path
              d="M14 24 V14 H24 M96 14 H106 V24 M14 96 V106 H24 M96 106 H106 V96"
              fill="none"
              stroke={highlight ? 'rgba(251,191,36,0.68)' : 'rgba(226,232,240,0.32)'}
              strokeWidth="1.4"
            />
          </svg>
          <span
            aria-hidden="true"
            className={cn(
              'pointer-events-none relative z-10 flex h-12 w-12 items-center justify-center rounded-full border bg-[#0e1920]/75 backdrop-blur-[1px]',
              highlight
                ? 'border-amber-300/85 text-amber-100 shadow-[0_0_24px_rgba(245,158,11,0.48),inset_0_0_14px_rgba(251,191,36,0.25)]'
                : 'border-white/30 text-stone-100 shadow-[inset_0_0_14px_rgba(255,244,214,0.12)]',
            )}
          >
            <span className="font-display text-2xl font-bold tracking-wider drop-shadow-[0_1px_4px_rgba(0,0,0,0.65)]">
              {fallbackGlyph}
            </span>
          </span>
          <span
            aria-hidden="true"
            className={cn(
              'pointer-events-none absolute bottom-1.5 right-1.5 z-10 rounded-[2px] border px-1 py-px font-serif text-[8px] font-bold leading-none',
              highlight
                ? 'border-amber-300/65 bg-rose-900/85 text-amber-100'
                : 'border-rose-400/45 bg-rose-950/75 text-rose-200/90',
            )}
          >
            印
          </span>
        </span>
      );
    }
    return (
      <span
        className={cn(
          'flex shrink-0 items-center justify-center rounded-md border bg-[#0f181e] font-display transition',
          highlight ? 'border-amber-300/55' : 'border-white/15',
          glyphClassName,
          className,
        )}
        aria-hidden={alt ? undefined : 'true'}
      >
        {fallbackGlyph}
      </span>
    );
  }

  return (
    <span
      className={cn(
        'relative block shrink-0 overflow-hidden rounded-md border bg-[#0e151a] transition',
        highlight ? 'border-amber-300/60 shadow-[0_0_12px_rgba(226,185,108,0.16)]' : 'border-white/15',
        className,
      )}
    >
      {!loaded ? (
        <span
          aria-hidden="true"
          className={cn(
            'absolute inset-0 flex items-center justify-center bg-[#121e25] font-display text-amber-200/80',
            glyphClassName,
          )}
        >
          {fallbackGlyph}
        </span>
      ) : null}
      <img
        src={inkAssetUrl(slug)}
        alt={alt}
        loading="eager"
        decoding="async"
        draggable={false}
        onLoad={() => setLoaded(true)}
        onError={() => setFailed(true)}
        className={cn(
          'relative z-10 h-full w-full object-cover object-top transition-opacity duration-150',
          loaded ? 'opacity-100' : 'opacity-0',
        )}
      />
    </span>
  );
}

/** 本命法宝玄墨鎏金器物画（一宝四态 100% 完整覆盖） */
export function NatalArtifactArt({
  form,
  fallbackChar,
  className = 'h-16 w-16',
}: {
  form: NatalArtifactForm;
  fallbackChar: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const slug = ARTIFACT_INK_SLUGS[form];

  if (!slug || failed) {
    return (
      <span
        className={cn(
          'flex shrink-0 items-center justify-center rounded-xl border border-amber-300/35 bg-[#0e151a] font-display text-2xl font-bold text-amber-100',
          className,
        )}
        aria-hidden="true"
      >
        {fallbackChar}
      </span>
    );
  }

  return (
    <span
      className={cn(
        'relative block shrink-0 overflow-hidden rounded-xl border border-amber-300/30 bg-[#0e151a] shadow-[inset_0_1px_0_rgba(255,244,218,0.08)]',
        className,
      )}
    >
      <img
        key={slug}
        src={inkAssetUrl(slug)}
        alt=""
        aria-hidden="true"
        loading="lazy"
        decoding="async"
        draggable={false}
        onError={() => setFailed(true)}
        className="h-full w-full object-cover"
      />
    </span>
  );
}

/** 山海秘境古籍水墨山水暗纹底图（右侧意境留白，左侧渐变融入玄墨确保文字清晰第一） */
export function RealmBackdropArt({ realmId }: { realmId: ExpeditionRealmId }) {
  const [failed, setFailed] = useState(false);
  const slug = REALM_INK_SLUGS[realmId];
  if (!slug || failed) return null;

  return (
    <div
      className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
      aria-hidden="true"
    >
      <img
        key={slug}
        src={inkAssetUrl(slug)}
        alt=""
        loading="lazy"
        decoding="async"
        draggable={false}
        onError={() => setFailed(true)}
        className="h-full w-full object-cover object-right opacity-[0.28] transition-opacity duration-300"
      />
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(90deg, rgba(14,21,26,0.96) 0%, rgba(14,21,26,0.82) 48%, rgba(14,21,26,0.42) 100%), linear-gradient(180deg, rgba(14,21,26,0.28) 0%, rgba(14,21,26,0.88) 100%)',
        }}
      />
    </div>
  );
}
