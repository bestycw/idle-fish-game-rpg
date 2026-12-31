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

/** 首批玄墨鎏金古籍水墨人物/名宿肖像映射（无图角色自动平滑回退古典篆印字格） */
const PORTRAIT_INK_SLUGS: Record<string, string> = {
  hero: 'portrait-hero',
  quyuan: 'portrait-quyuan',
  zhangfei: 'portrait-zhangfei',
  zhaoyun: 'portrait-zhaoyun',
  huatuo: 'portrait-huatuo',
  guanyu: 'portrait-guanyu',
  aspect_libai: 'portrait-libai',
  libai: 'portrait-libai',
  aspect_hanxin: 'portrait-hanxin',
  hanxin: 'portrait-hanxin',
  aspect_caocao: 'portrait-caocao',
  caocao: 'portrait-caocao',
};

export function hasInkPortrait(id: string | undefined): boolean {
  return Boolean(id && PORTRAIT_INK_SLUGS[id]);
}

function inkAssetUrl(slug: string): string {
  return `${import.meta.env.BASE_URL}art/ink/${slug}.webp`;
}

/** 角色 / 名宿法相水墨肖像框（无图或加载失败时平滑回退到古典单字篆印） */
export function InkPortrait({
  id,
  fallbackGlyph,
  alt = '',
  className = 'h-9 w-9',
  glyphClassName = 'text-base',
  highlight = false,
}: {
  id?: string;
  fallbackGlyph: string;
  alt?: string;
  className?: string;
  glyphClassName?: string;
  highlight?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const slug = id ? PORTRAIT_INK_SLUGS[id] : undefined;

  if (!slug || failed) {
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
      <img
        src={inkAssetUrl(slug)}
        alt={alt}
        loading="lazy"
        decoding="async"
        draggable={false}
        onError={() => setFailed(true)}
        className="h-full w-full object-cover object-top"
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
