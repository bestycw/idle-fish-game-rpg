import {
  EQUIP_SLOTS,
  RARITY_LABELS,
  SLOT_NAMES,
  SLOT_SHORT_NAMES,
  UNIT_TEMPLATES,
  MAX_PARTY_SIZE,
  applyGrowthTrack,
  cultivationNodeMinLevel,
  maxUnlockedCultivationNodes,
  previewCultivationStep,
  expToNextLevel,
  autoEquipBest,
  createEquipmentFitReader,
  breakthroughLabel,
  chooseStarBranch,
  compareRosterTemplates,
  deriveGrowthStats,
  countEquippedSets,
  equipItem,
  getProgress,
  getSkill,
  getTemplate,
  grantCurrency,
  isMaxRealm,
  isOwned,
  itemsForSlot,
  wearBlockedReason,
  minBreakthroughLevel,
  overLevelCount,
  overLevelFoundationGain,
  listBreakthroughPerkRows,
  listGrowthTracks,
  listStarTrackRows,
  maxStarForTemplate,
  CULTIVATION_NODES_PER_TIER,
  MORPH_DEFS,
  ratingToPct,
  tenacityNote,
  respecStarBranch,
  roleLabel,
  skillDisplayFor,
  starBranchRespecCost,
  sumEquipmentBonuses,
  unequipSlot,
  bindMorphStone,
  isItemUnseen,
  itemPower,
  characterPower,
  displayCharacterPower,
  displayStat,
  evaluateUnitSkillProfile,
  evaluateUnitSoulAspectFactor,
  formatPower,
  starShardCost,
  consolidateGearToCoreSixSlots,
  CORE_EQUIP_SLOTS,
  characterIntro,
  bondsFor,
  getLegendTagDef,
  legendTagsFor,
  CIRCLE_LABELS,
  getZhongtuEntry,
  zhongtuNameById,
  markItemSeen,
  previewLoadout,
  resolveSetId,
  resolveWorldPreset,
  type EquipSlot,
  type Equipment,
  type GrowthTrackId,
  type PlayerState,
  type Rarity,
  type Role,
} from '@moyu/game-core';
import { useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Popover } from 'radix-ui';
import { skillSpecialty } from '../shared/unitViews';
import { Progress } from '@/components/ui/progress';
import { cn } from '@/lib/utils';
import { rarityFrame, rarityFrameLocked, rarityNameTone } from '@/lib/tones';
import { EquipTooltip } from '../inventory/EquipTooltip';
import { EquipmentFitPanel } from '@/components/game/EquipmentFitPanel';
import { MedicChoice } from '@/components/game/MedicChoice';
import { EquipPopoverContent } from '../inventory/EquipPopoverContent';
import { EquipBagCell } from '../inventory/EquipBagCell';
import { RealmMeridian } from './RealmMeridian';
import { SkillManual } from './SkillManual';
import { TermLabel } from '../shared/TermGloss';
import { EquipmentArt } from '@/components/game/EquipmentArt';
import { EquipSlotSymbol, RoleSymbol } from '@/components/game/DaoSymbols';
import { InkPortrait } from '@/components/game/InkArt';
import { ResourceArt } from '@/components/game/ItemArt';
import { EquipmentRarityBadge } from '@/components/game/EquipmentRarityBadge';
import { InfoTip } from '@/components/game/InfoTip';
import { equipmentDisplayName, equipmentRarityLabel, equipmentRarityStyle } from '@/lib/equipmentRarity';
import { unitDisplayName } from '@/lib/unitName';

type SheetTab = 'stats' | 'realm' | 'skill' | 'gear';

/** 人物卡六核心槽位（主兵/副器/战甲/道履/灵饰①/灵饰②） */
const GEAR_BODY: EquipSlot[] = ['weapon', 'offhand', 'chest'];
const GEAR_ALL_SIX: EquipSlot[] = ['weapon', 'offhand', 'chest', 'feet', 'trinket1', 'trinket2'];
const LEGACY_EXTRA_SLOTS: EquipSlot[] = ['head', 'hands', 'legs', 'neck', 'ring1', 'ring2'];

function slotPopupPlacement(slot: EquipSlot): {
  side: 'top' | 'bottom' | 'left' | 'right';
  align: 'start' | 'center' | 'end';
} {
  const body = GEAR_BODY.indexOf(slot);
  if (body >= 0) {
    return { side: body < 3 ? 'right' : 'left', align: 'start' };
  }
  return { side: 'top', align: 'start' };
}

function signedInt(n: number): string | null {
  const r = Math.round(n);
  if (r === 0) return null;
  return r > 0 ? `+${r}` : `${r}`;
}

function signedPctPoints(n: number): string | null {
  if (Math.abs(n) < 0.0005) return null;
  const v = n * 100;
  const t = Math.abs(v) >= 10 ? v.toFixed(0) : v.toFixed(1);
  return n > 0 ? `+${t}%` : `${t}%`;
}

function DeltaMark({ text }: { text: string | null }) {
  if (!text) return null;
  const up = text.startsWith('+');
  return (
    <span className={cn('font-mono text-[9px] tabular-nums', up ? 'text-emerald-700' : 'text-rose-700')}>
      {text}
    </span>
  );
}

function CompactGearStatRibbon({
  mains,
  ratings,
  rares,
  bonus,
}: {
  mains: { label: string; value: number; delta: number }[];
  ratings: { label: string; pct: number; deltaPct: number; note?: string }[];
  rares: { label: string; text: string; active: boolean; delta: string | null }[];
  bonus: { atk: number; def: number; res: number; maxHp: number; spd: number };
}) {
  const rareShown = rares.filter((row) => row.active || row.delta);
  return (
    <div className="space-y-2 border-b border-white/[0.08] pb-3">
      <div className="grid grid-cols-5 gap-2">
        {mains.map((row) => (
          <div key={row.label} className="min-w-0">
            <span className="block text-[10px] text-muted-foreground">{row.label}</span>
            <div className="mt-0.5 flex items-baseline gap-1">
              <strong className="font-mono text-base font-bold tabular-nums text-amber-100">
                {row.value}
              </strong>
              <DeltaMark text={signedInt(row.delta)} />
            </div>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[11px] text-stone-300/90">
        {ratings.map((row) => (
          <span key={row.label} className="inline-flex items-baseline gap-1">
            <TermLabel label={row.label} localNote={row.note} className="text-[10px] text-muted-foreground" />
            <b className="font-mono tabular-nums text-stone-200">{Math.round(row.pct * 100)}%</b>
            <DeltaMark text={signedPctPoints(row.deltaPct)} />
          </span>
        ))}
        <InfoTip
          label="稀有与装备贡献"
          title="稀有属性与装备加成"
          tone="stone"
          body={
            <div className="space-y-2">
              {rareShown.length > 0 ? (
                <div className="flex flex-wrap gap-x-3 gap-y-1">
                  {rareShown.map((row) => (
                    <span key={row.label} className="font-mono text-[11px]">
                      {row.label} <b className="text-amber-200">{row.text}</b>
                    </span>
                  ))}
                </div>
              ) : (
                <p>暂无额外稀有词条</p>
              )}
              <div className="border-t border-white/10 pt-1.5 font-mono text-[10px] text-emerald-300">
                装备贡献：攻+{displayStat(bonus.atk)} · 防+{displayStat(bonus.def)} · 抗+{displayStat(bonus.res)} · 血+{displayStat(bonus.maxHp)} · 身法+{Math.round(bonus.spd)}
              </div>
            </div>
          }
        />
      </div>
    </div>
  );
}

function StarRow({ star, max }: { star: number; max: number }) {
  return (
    <span className="inline-flex gap-0.5 text-sm leading-none" aria-label={`星级 ${star}`}>
      {Array.from({ length: max }, (_, i) => (
        <span key={i} className={i < star ? 'text-primary' : 'text-border'}>
          ★
        </span>
      ))}
    </span>
  );
}

function itemById(player: PlayerState, id: string | undefined): Equipment | undefined {
  if (!id) return undefined;
  return player.inventory.find((e) => e.id === id);
}

function growthPct(value: number, max: number) {
  return max <= 0 ? 0 : Math.min(100, Math.round((value / max) * 100));
}

export type DesktopInspectTarget = {
  slot: EquipSlot;
  itemId: string;
  mode: 'worn' | 'candidate';
} | null;

type CharacterSheetProps = {
  onFormation?: () => void;
  player: PlayerState;
  templateId: string;
  initialTab?: SheetTab;
  setPlayer: React.Dispatch<React.SetStateAction<PlayerState>>;
  onBack: () => void;
  onNotice?: (msg: string) => void;
  onGoGacha?: () => void;
  onDesktopInspect?: (target: DesktopInspectTarget) => void;
  onTabChange?: (tab: SheetTab) => void;
};

/* ─── Morph Stone Section ─────────────────────────────────────── */

function MorphStoneSection({
  player,
  templateId,
  setPlayer,
  notice,
  showMorphPicker,
  setShowMorphPicker,
}: {
  player: PlayerState;
  templateId: string;
  setPlayer: React.Dispatch<React.SetStateAction<PlayerState>>;
  notice: (msg: string) => void;
  showMorphPicker: boolean;
  setShowMorphPicker: (v: boolean) => void;
}) {
  const currentMorphId = player.characterMorphs?.[templateId];
  const currentMorph = currentMorphId ? MORPH_DEFS[currentMorphId] : undefined;
  const morphStones = player.morphStones ?? [];

  if (morphStones.length === 0 && !currentMorph) return null;

  const onSelectMorph = (morphId: string) => {
    setPlayer((p) => {
      const r = bindMorphStone(p, templateId, morphId);
      notice(r.message);
      return r.ok ? r.state : p;
    });
    setShowMorphPicker(false);
  };

  return (
    <div className="mt-3 rounded-lg border border-purple-400/30 bg-card/40 px-2.5 py-2">
      <div className="flex items-center justify-between">
        <div className="text-[11px]">
          <span className="text-purple-800/90">形态石</span>
          {currentMorph ? (
            <span className="ml-1.5 text-foreground/90">
              ◆ {currentMorph.name}（{currentMorph.description}）
            </span>
          ) : (
            <span className="ml-1.5 text-muted-foreground">未绑定</span>
          )}
        </div>
        {morphStones.length > 0 && (
          <button
            type="button"
            onClick={() => setShowMorphPicker(!showMorphPicker)}
            className="rounded border border-purple-400/40 bg-purple-400/10 px-1.5 py-0.5 text-[10px] text-purple-800"
          >
            更换
          </button>
        )}
      </div>
      {showMorphPicker && (
        <div className="mt-2 space-y-1 rounded border border-purple-400/20 bg-card/60 p-2">
          <p className="text-[10px] text-purple-800/80">选择形态石绑定：</p>
          <div className="flex flex-wrap gap-1">
            {morphStones.map((morphId, idx) => {
              const def = MORPH_DEFS[morphId];
              if (!def) return null;
              return (
                <button
                  key={`${morphId}-${idx}`}
                  type="button"
                  onClick={() => onSelectMorph(morphId)}
                  className="rounded border border-purple-400/30 bg-purple-400/5 px-1.5 py-0.5 text-[10px] text-purple-800"
                >
                  {def.name}（{def.description}）
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/** 伙伴详情 · 布局 A：立绘位 + 属性/技能/装备；养成按钮在属性页 */
export function CharacterSheet({
  player,
  templateId,
  initialTab,
  setPlayer,
  onBack,
  onNotice,
  onGoGacha,
  onFormation,
  onDesktopInspect,
  onTabChange,
}: CharacterSheetProps) {
  const preset = resolveWorldPreset(player);
  const notice = onNotice ?? (() => undefined);
  const [pickingSlot, setPickingSlot] = useState<EquipSlot | null>(null);
  const [previewItemId, setPreviewItemId] = useState<string | null>(null);
  const [slotPopup, setSlotPopup] = useState(false);
  const [tab, setTab] = useState<SheetTab>(initialTab ?? 'gear');
  const [focusBranchStar, setFocusBranchStar] = useState<number | null>(null);
  const [showMorphPicker, setShowMorphPicker] = useState(false);
  const template = getTemplate(templateId);

  const progress = template ? getProgress(player, templateId) : null;
  const derived = template && progress ? deriveGrowthStats(template, progress) : null;
  const bonus = useMemo(() => sumEquipmentBonuses(player, templateId), [player, templateId]);
  const liveBonus = useMemo(() => {
    if (!pickingSlot || !previewItemId) return bonus;
    return sumEquipmentBonuses(
      previewLoadout(player, templateId, { [pickingSlot]: previewItemId }),
      templateId,
    );
  }, [bonus, pickingSlot, previewItemId, player, templateId]);
  const owned = template ? isOwned(player, templateId) : false;
  const tracks = useMemo(() => listGrowthTracks(), []);
  const displayPowerScale = useMemo(
    () =>
      template
        ? displayCharacterPower(player, templateId) / Math.max(1, characterPower(player, templateId))
        : 1,
    [player, template, templateId],
  );
  const starCap = maxStarForTemplate(templateId);
  const starTrackRows = useMemo(
    () =>
      listStarTrackRows(
        templateId,
        progress?.star ?? 0,
        progress?.starBranch,
      ),
    [templateId, progress?.star, progress?.starBranch],
  );
  const respecCost = useMemo(() => starBranchRespecCost(player), [player]);
  const pendingBranchStars = useMemo(
    () =>
      starTrackRows
        .filter((r) => r.unlocked && r.branches?.length && !r.chosenBranch && !r.followsIdentity)
        .map((r) => r.star),
    [starTrackRows],
  );
  const btRows = useMemo(
    () => listBreakthroughPerkRows(templateId, progress?.breakthroughTier ?? 0),
    [templateId, progress?.breakthroughTier],
  );
  const skillInfo = useMemo(
    () => (template ? skillDisplayFor(templateId, player) : null),
    [player, template, templateId],
  );
  // 比较仅读取这些快照字段；标记已读、提示或货币变化无需重算全行囊。
  const fitReader = useMemo(() => createEquipmentFitReader(player, templateId),
    [player.inventory, player.characterEquip, player.roster, player.characterMorphs, templateId]);
  const candidateEntries = useMemo(() => pickingSlot
    ? itemsForSlot(player, pickingSlot, templateId).map(item => ({ item, fit: fitReader(item.id) }))
      .sort((a, b) => Number(Boolean(a.fit?.blocked)) - Number(Boolean(b.fit?.blocked))
        || (b.fit?.powerDelta ?? 0) - (a.fit?.powerDelta ?? 0))
    : [], [player.inventory, player.characterEquip, pickingSlot, templateId, fitReader]);
  const candidates = useMemo(() => candidateEntries.map(entry => entry.item), [candidateEntries]);
  const candidateFits = useMemo(() => new Map(candidateEntries.map(entry => [entry.item.id, entry.fit])), [candidateEntries]);

  if (!template || !progress || !derived) {
    return (
      <div className="space-y-3 p-2">
        <p>未找到伙伴</p>
        <button type="button" className="text-primary underline" onClick={onBack}>
          返回
        </button>
      </div>
    );
  }

  const skill = skillInfo;
  const baseSkill = getSkill(template.skillId);
  const spec = baseSkill ? skillSpecialty(baseSkill) : null;
  const minBreakLv = minBreakthroughLevel(progress.breakthroughTier);
  const overLv = overLevelCount(progress.level, progress.breakthroughTier);
  const foundationSaved = Math.round((progress.foundationPct ?? 0) * 1000) / 10;
  const foundationPending = Math.round(overLevelFoundationGain(progress.level, progress.breakthroughTier) * 1000) / 10;
  const realm = breakthroughLabel(progress.breakthroughTier);
  const nodes = progress.cultivationNodes ?? 0;
  const levelTrack = tracks.find((t) => t.id === 'level');
  const starTrack = tracks.find((t) => t.id === 'star');
  const levelPrev = levelTrack?.preview(player, templateId);
  const cultivatePrev = tracks.find((t) => t.id === 'cultivate')?.preview(player, templateId);
  const btPrev = tracks.find((t) => t.id === 'breakthrough')?.preview(player, templateId);
  const starPrev = starTrack?.preview(player, templateId);
  const realmHint =
    nodes >= CULTIVATION_NODES_PER_TIER
      ? (btPrev?.costLine ?? '可破境')
      : (cultivatePrev?.costLine ?? `本境 ${nodes}/${CULTIVATION_NODES_PER_TIER} 重`);
  const onField = player.formation[templateId] != null;
  const intro = characterIntro(templateId);

  const display = {
    atk: derived.atk + bonus.atk,
    def: derived.def + bonus.def,
    res: derived.res + bonus.res,
    
    maxHp: derived.maxHp + bonus.maxHp,
    spd: derived.spd + bonus.spd,
    critRating: derived.critRating + bonus.critRating,
    critDmgRating: derived.critDmgRating + bonus.critDmgRating,
    penRating: derived.penRating + bonus.penRating,
    tenacityRating: derived.tenacityRating + bonus.tenacityRating,
    masteryRating: derived.masteryRating + bonus.masteryRating,
    fortuneRating: derived.fortuneRating + bonus.fortuneRating,
    
    dodge: derived.dodge + bonus.dodge,
    lifesteal: derived.lifesteal + bonus.lifesteal,
    critResist: derived.critResist + bonus.critResist,
    block: derived.block + bonus.block,
    counter: derived.counter + bonus.counter,
    echo: derived.echo + bonus.echo,
    qiSiphon: bonus.qiSiphon,
    qiRefund: bonus.qiRefund,
  };

  const liveDisplay = {
    atk: derived.atk + liveBonus.atk,
    def: derived.def + liveBonus.def,
    res: derived.res + liveBonus.res,
    maxHp: derived.maxHp + liveBonus.maxHp,
    spd: derived.spd + liveBonus.spd,
    critRating: derived.critRating + liveBonus.critRating,
    critDmgRating: derived.critDmgRating + liveBonus.critDmgRating,
    penRating: derived.penRating + liveBonus.penRating,
    tenacityRating: derived.tenacityRating + liveBonus.tenacityRating,
    masteryRating: derived.masteryRating + liveBonus.masteryRating,
    fortuneRating: derived.fortuneRating + liveBonus.fortuneRating,
    dodge: derived.dodge + liveBonus.dodge,
    lifesteal: derived.lifesteal + liveBonus.lifesteal,
    critResist: derived.critResist + liveBonus.critResist,
    block: derived.block + liveBonus.block,
    counter: derived.counter + liveBonus.counter,
    echo: derived.echo + liveBonus.echo,
    qiSiphon: liveBonus.qiSiphon,
    qiRefund: liveBonus.qiRefund,
  };

  const gearMains = [
    { label: '攻击', value: displayStat(liveDisplay.atk), delta: displayStat(liveDisplay.atk) - displayStat(display.atk) },
    { label: '防御', value: displayStat(liveDisplay.def), delta: displayStat(liveDisplay.def) - displayStat(display.def) },
    { label: '灵防', value: displayStat(liveDisplay.res), delta: displayStat(liveDisplay.res) - displayStat(display.res) },
    { label: '生命', value: displayStat(liveDisplay.maxHp), delta: displayStat(liveDisplay.maxHp) - displayStat(display.maxHp) },
    { label: '身法', value: liveDisplay.spd, delta: liveDisplay.spd - display.spd },
  ];

  const gearRatings = (
    [
      ['暴击', 'critRating'],
      ['暴伤', 'critDmgRating'],
      ['穿透', 'penRating'],
      ['坚韧', 'tenacityRating'],
      ['精通', 'masteryRating'],
    ] as const
  ).map(([label, key]) => {
    const cur = ratingToPct(display[key], key);
    const live = ratingToPct(liveDisplay[key], key);
    return { label, pct: live, deltaPct: live - cur, note: key === 'tenacityRating' ? tenacityNote(liveDisplay[key]) : undefined };
  });

  const secondaryRows = [
    { label: '暴击', rating: display.critRating, pct: ratingToPct(display.critRating, 'critRating') },
    {
      label: '暴伤',
      rating: display.critDmgRating,
      pct: ratingToPct(display.critDmgRating, 'critDmgRating'),
    },
    { label: '穿透', rating: display.penRating, pct: ratingToPct(display.penRating, 'penRating') },
    { label: '坚韧', rating: display.tenacityRating, pct: ratingToPct(display.tenacityRating, 'tenacityRating') },
    {
      label: '精通',
      rating: display.masteryRating,
      pct: ratingToPct(display.masteryRating, 'masteryRating'),
    },
  ];

  const fortunePct = ratingToPct(liveDisplay.fortuneRating, 'fortuneRating');
  const fortuneCur = ratingToPct(display.fortuneRating, 'fortuneRating');
  const rareRows = [
    {
      label: '格挡',
      text: `${Math.round(liveDisplay.block * 100)}%`,
      active: liveDisplay.block > 0,
      delta: signedPctPoints(liveDisplay.block - display.block),
    },
    {
      label: '闪避',
      text: `${Math.round(liveDisplay.dodge * 100)}%`,
      active: liveDisplay.dodge > 0,
      delta: signedPctPoints(liveDisplay.dodge - display.dodge),
    },
    {
      label: '吸血',
      text: `${Math.round(liveDisplay.lifesteal * 100)}%`,
      active: liveDisplay.lifesteal > 0,
      delta: signedPctPoints(liveDisplay.lifesteal - display.lifesteal),
    },
    {
      label: '回响',
      text: `${Math.round(liveDisplay.echo * 100)}%`,
      active: liveDisplay.echo > 0,
      delta: signedPctPoints(liveDisplay.echo - display.echo),
    },
    {
      label: '锁息',
      text: `${liveDisplay.qiSiphon}`,
      active: liveDisplay.qiSiphon > 0,
      delta: signedInt(liveDisplay.qiSiphon - display.qiSiphon),
    },
    {
      label: '抗暴',
      text: `${Math.round(liveDisplay.critResist * 100)}%`,
      active: liveDisplay.critResist > 0,
      delta: signedPctPoints(liveDisplay.critResist - display.critResist),
    },
    {
      label: '反击',
      text: `${Math.round(liveDisplay.counter * 100)}%`,
      active: liveDisplay.counter > 0,
      delta: signedPctPoints(liveDisplay.counter - display.counter),
    },
    {
      label: '回元',
      text: `${liveDisplay.qiRefund}`,
      active: liveDisplay.qiRefund > 0,
      delta: signedInt(liveDisplay.qiRefund - display.qiRefund),
    },
    {
      label: '气运',
      text: `${Math.round(fortunePct * 100)}%`,
      active: true,
      delta: signedPctPoints(fortunePct - fortuneCur),
    },
  ];

  const basePower = displayCharacterPower(player, templateId);
  const previewPower =
    pickingSlot && previewItemId
      ? displayCharacterPower(
          previewLoadout(player, templateId, { [pickingSlot]: previewItemId }),
          templateId,
        )
      : basePower;

  const run = (trackId: GrowthTrackId) => {
    if (!owned) {
      notice('尚未获得，请先去召唤。');
      return;
    }
    setPlayer((p) => {
      const result = applyGrowthTrack(p, trackId, templateId);
      if (!result.ok) {
        notice(result.message);
        return p;
      }
      notice(result.message);
      if (trackId === 'star' && result.needBranch) {
        setFocusBranchStar(result.state.roster[templateId]?.star ?? null);
        setTab('skill');
      }
      return result.state;
    });
  };

  const pickBranch = (star: number, branchId: string) => {
    setPlayer((p) => {
      const progressNow = getProgress(p, templateId);
      const existing = progressNow.starBranch?.[3] ?? progressNow.starBranch?.[star];
      const result = existing
        ? respecStarBranch(p, templateId, star, branchId)
        : chooseStarBranch(p, templateId, star, branchId);
      notice(result.message);
      if (result.ok) {
        setFocusBranchStar(null);
        return result.state;
      }
      return p;
    });
  };

  const openSlot = (slot: EquipSlot) => {
    if (!owned) {
      notice('未获得伙伴不可换装。');
      return;
    }
    const map = player.characterEquip?.[templateId] ?? {};
    const list = itemsForSlot(player, slot, templateId);
    setTab('gear');
    setShowMorphPicker(false);
    if (pickingSlot === slot && map[slot]) {
      setPreviewItemId(null);
      setSlotPopup((v) => {
        const next = !v;
        onDesktopInspect?.(next ? { slot, itemId: map[slot]!, mode: 'worn' } : null);
        return next;
      });
      return;
    }
    if (!map[slot] && list.length === 0) {
      notice(`行囊中没有「${SLOT_NAMES[slot] ?? slot}」可穿。`);
      setPickingSlot(null);
      setSlotPopup(false);
      setPreviewItemId(null);
      onDesktopInspect?.(null);
      return;
    }
    if (map[slot]) setPlayer((p) => markItemSeen(p, map[slot]!));
    setPickingSlot(slot);
    setPreviewItemId(null);
    setSlotPopup(Boolean(map[slot]));
    onDesktopInspect?.(map[slot] ? { slot, itemId: map[slot]!, mode: 'worn' } : null);
  };

  const runAutoEquip = () => {
    setPlayer((p) => {
      const r = autoEquipBest(p, templateId);
      notice(
        r.changed > 0
          ? `已安全整理 ${r.changed} 件，保留原有器纹与生效套装；换打法可手动比较。`
          : '没有安全提升参考分的替换；未抢装或拆套装，仍可手动换打法。',
      );
      return r.state;
    });
    setPickingSlot(null);
    setPreviewItemId(null);
    setSlotPopup(false);
    onDesktopInspect?.(null);
  };

  const charEquipMap = player.characterEquip?.[templateId] ?? {};
  const unitPowerScale =
    displayCharacterPower(player, templateId) / Math.max(1, characterPower(player, templateId));
  const isCompactMobile = typeof window !== 'undefined' && window.innerWidth < 1024;
  const takenByOthers = new Set(Object.entries(player.characterEquip ?? {}).filter(([id]) => id !== templateId)
    .flatMap(([, slots]) => Object.values(slots ?? {})));
  const spareItems = player.inventory.filter(item => !Object.values(charEquipMap).includes(item.id) && !takenByOthers.has(item.id));
  const renderSlot = (slot: EquipSlot) => {
    const item = itemById(player, charEquipMap[slot]);
    const active = pickingSlot === slot;
    const placement = slotPopupPlacement(slot);
    const slotBtn = (
      <button
        type="button"
        title={item ? `${equipmentRarityLabel(item.rarity)} · ${equipmentDisplayName(item)}` : SLOT_NAMES[slot]}
        aria-label={item ? `${SLOT_NAMES[slot]} · ${equipmentRarityLabel(item.rarity)} · ${equipmentDisplayName(item)}` : `${SLOT_NAMES[slot]} · 空槽`}
        aria-pressed={active}
        data-rarity={item?.rarity}
        style={item ? equipmentRarityStyle(item.rarity) : undefined}
        onClick={() => openSlot(slot)}
        className={cn(
          'stage-character-slot relative flex w-full min-w-0 items-center overflow-hidden rounded-md border',
          item ? 'equip-rarity-surface' : 'border-dashed border-border/70 bg-background/50 text-muted-foreground',
          active && 'equip-selected',
        )}
      >
        {item ? <EquipmentRarityBadge rarity={item.rarity} short /> : null}
        {active ? <span className="equip-state-marker" aria-hidden="true">✓</span> : null}
        <span className="equip-character-slot-position inline-flex items-center gap-0.5">
          <EquipSlotSymbol slot={slot} size={10} className="opacity-70" />
          {SLOT_SHORT_NAMES[slot] ?? slot}
        </span>
        <EquipmentArt slot={slot} preset={item ? preset : undefined} itemName={item?.name} className="stage-character-slot-art" />
        {item ? (
          <span className="equip-character-slot-name equip-rarity-name max-w-full truncate">
            {item.enhanceLevel > 0 ? `+${item.enhanceLevel} ` : ''}
            {equipmentDisplayName(item)}
          </span>
        ) : (
          <span className="font-display text-3xl leading-none text-muted-foreground/70">+</span>
        )}
        {item ? (
          <span className="equip-character-slot-power">
            {formatPower(
              Math.round(
                itemPower(item) *
                  (displayCharacterPower(player, templateId) / Math.max(1, characterPower(player, templateId))),
              ),
            )}
          </span>
        ) : null}
      </button>
    );

    if (!item) return <div key={slot} className="min-w-0 w-full">{slotBtn}</div>;

    const setKey = item.setId ? (resolveSetId(item.setId) ?? item.setId) : undefined;
    const equippedItems = EQUIP_SLOTS
      .map((s) => (charEquipMap[s] ? itemById(player, charEquipMap[s]) : undefined))
      .filter(Boolean) as Equipment[];
    const setCounts = countEquippedSets(equippedItems.map((it) => it.setId));

    return (
      <div key={slot} className="min-w-0 w-full">
      <Popover.Root
        modal={false}
        open={!isCompactMobile && !onDesktopInspect && active && slotPopup}
        onOpenChange={(next) => {
          if (!next) setSlotPopup(false);
        }}
      >
        <Popover.Anchor asChild>{slotBtn}</Popover.Anchor>
        <EquipPopoverContent
          rarity={item.rarity}
          side={placement.side}
          align={placement.align}
          topCollisionPadding={200}
          showArrow
          footer={
            <div className="border-t border-border/50 px-2.5 py-2">
              <button
                type="button"
                className="w-full rounded-md border border-border/70 py-1.5 text-sm text-muted-foreground"
                onClick={() => {
                  setPlayer((p) => unequipSlot(p, item.slot, templateId));
                  setSlotPopup(false);
                }}
              >
                卸下
              </button>
            </div>
          }
        >
          <EquipTooltip
            compact
            item={item}
            preset={preset}
            powerScale={unitPowerScale}
            setPieceCount={setKey ? (setCounts.get(setKey) ?? 0) : undefined}
          />
        </EquipPopoverContent>
      </Popover.Root>
      {isCompactMobile && active && slotPopup && typeof document !== 'undefined'
        ? createPortal(
            <div
              role="dialog"
              aria-modal="true"
              aria-label="已穿戴装备检视"
              className="fixed inset-0 z-[95] flex items-end justify-center bg-black/75 p-2.5 backdrop-blur-sm lg:hidden"
              onClick={() => setSlotPopup(false)}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="flex max-h-[82vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-amber-400/35 bg-[#0c1820] shadow-2xl"
              >
                <header className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 px-3.5 py-2.5">
                  <strong className="font-display text-sm text-amber-100">已穿戴装备检视</strong>
                  <button
                    type="button"
                    onClick={() => setSlotPopup(false)}
                    className="btn-subtle px-2.5 py-1 text-xs"
                  >
                    关闭
                  </button>
                </header>
                <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2.5">
                  <EquipTooltip
                    item={item}
                    preset={preset}
                    powerScale={unitPowerScale}
                    setPieceCount={setKey ? (setCounts.get(setKey) ?? 0) : undefined}
                  />
                </div>
                <footer className="flex shrink-0 items-center gap-2 border-t border-white/12 bg-[#0a151c]/98 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2.5">
                  <button
                    type="button"
                    className="btn-jade btn-jade--gold flex-1 py-2 text-xs"
                    onClick={() => {
                      setSlotPopup(false);
                      setPickingSlot(item.slot);
                    }}
                  >
                    更换装备 ↓
                  </button>
                  <button
                    type="button"
                    className="btn-subtle flex-1 py-2 text-xs text-stone-200"
                    onClick={() => setSlotPopup(false)}
                  >
                    保留
                  </button>
                  <button
                    type="button"
                    className="rounded-lg border border-rose-400/45 bg-rose-950/45 px-3 py-2 text-xs font-medium text-rose-100"
                    onClick={() => {
                      setPlayer((p) => unequipSlot(p, item.slot, templateId));
                      setSlotPopup(false);
                    }}
                  >
                    卸下
                  </button>
                </footer>
              </div>
            </div>,
            document.body,
          )
        : null}
      </div>
    );
  };

  const tabs: { id: SheetTab; label: string }[] = template.isHero
    ? [
        { id: 'gear', label: '装备' },
        { id: 'stats', label: '属性' },
        { id: 'realm', label: '境界' },
        { id: 'skill', label: '技能' },
      ]
    : [
        { id: 'gear', label: '装备' },
        { id: 'stats', label: '属性' },
        { id: 'skill', label: '技能' },
      ];
  const activeTab: SheetTab = !template.isHero && tab === 'realm' ? 'stats' : tab;

  return (
    <div className="mx-auto flex w-full flex-col space-y-3.5">
      {/* 极简无框卷首：姓氏印 + 角色名与核心数据 + 生平羁绊玉简 + 快捷操作 */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <InkPortrait
            id={template.id}
            fallbackGlyph={unitDisplayName(player, template.id).slice(0, 1)}
            highlight={template.isHero || template.rarity === 'legendary'}
            className="size-12 sm:size-14 rounded-lg"
            glyphClassName={cn('text-xl', rarityFrame(template.rarity), rarityNameTone(template.rarity))}
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display truncate text-xl font-bold tracking-wide text-amber-100">
                {template.isHero ? '★ ' : ''}
                {unitDisplayName(player, template.id)}
              </h2>
              <StarRow star={progress.star} max={starCap} />
              {owned && progress.star < starCap && (progress.cardShards ?? 0) >= starShardCost(progress.star) ? (
                <button
                  type="button"
                  onClick={() => setTab('skill')}
                  className="rounded-full border border-amber-400/65 bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-200 transition hover:bg-amber-500/30"
                >
                  ✦ 可升星 →
                </button>
              ) : null}
              {onField ? (
                <span className="rounded bg-emerald-500/18 px-1.5 py-0.5 text-[10px] font-medium text-emerald-200">
                  出战
                </span>
              ) : null}
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] text-muted-foreground">
              <span>{realm}</span>
              {owned ? <span>· Lv.{progress.level}{overLv > 0 ? `（压境+${overLv}）` : ''}</span> : <span>· 未获</span>}
              {owned ? (
                <span title={`仙道战力 ${previewPower.toLocaleString('en-US')}`}>
                  · 战力 <b className="text-amber-200">{formatPower(previewPower)}</b>
                  {previewPower !== basePower ? (
                    <DeltaMark
                      text={`${previewPower > basePower ? '+' : '-'}${formatPower(Math.abs(previewPower - basePower))}`}
                    />
                  ) : null}
                </span>
              ) : null}
              {spec ? (
                <span className="inline-flex items-center gap-1">
                  · <RoleSymbol role={template.role} size={11} className="text-stone-400" />
                  {spec.label}
                </span>
              ) : null}
              {(() => {
                const meta = getZhongtuEntry(templateId);
                const bonds = bondsFor(templateId);
                const tagIds = legendTagsFor(templateId);
                if (!intro && !meta?.circleId && bonds.length === 0 && tagIds.length === 0) return null;
                const circleOverride: Record<string, string> = {
                  libai: '盛唐诗剑',
                  quyuan: '楚辞风骨',
                };
                const circle =
                  circleOverride[templateId] ??
                  (meta?.circleId ? CIRCLE_LABELS[meta.circleId] : null);
                const bondText = bonds
                  .slice(0, 4)
                  .map((b) => `${b.label}·${getTemplate(b.with)?.name ?? zhongtuNameById(b.with) ?? b.with}`)
                  .join('、');
                const tagText = tagIds
                  .map((id) => {
                    const def = getLegendTagDef(id);
                    if (!def) return id;
                    const tiers = def.tiers.map((t) => `${t.minCount}人${t.log}`).join('/');
                    return `${def.label}（${tiers}）`;
                  })
                  .join(' · ');
                return (
                  <InfoTip
                    label={
                      tagIds.length > 0
                        ? tagIds.map((id) => getLegendTagDef(id)?.label ?? id).join('·')
                        : '生平羁绊'
                    }
                    title={`${template.name} · 生平与羁绊`}
                    tone="stone"
                    body={
                      <div className="space-y-1.5">
                        {intro ? <p>{intro}</p> : null}
                        {circle || bondText ? (
                          <p className="text-stone-300">
                            {circle ? `故事圈 · ${circle}` : null}
                            {circle && bondText ? ' · ' : null}
                            {bondText || null}
                          </p>
                        ) : null}
                        {tagText ? <p className="text-amber-200">羁绊：{tagText}</p> : null}
                      </div>
                    }
                  />
                );
              })()}
            </div>
          </div>
        </div>

        {owned ? (
          <div className="flex shrink-0 items-center gap-1.5">
            {tab === 'gear' ? (
              <button
                type="button"
                onClick={runAutoEquip}
                className="btn-jade btn-jade--gold min-h-[36px] px-3 py-1.5 text-xs"
              >
                一键装备
              </button>
            ) : null}
            {onFormation ? (
              <button
                type="button"
                onClick={onFormation}
                className="btn-jade min-h-[36px] px-3 py-1.5 text-xs"
              >
                ❖ 九宫阵盘
              </button>
            ) : null}
          </div>
        ) : null}
      </header>

      {/* 常驻「双节拍养成条」：冲重/破境统一收归【仙途】主庭，消除多头重复入口 */}
      {owned && template.isHero ? (() => {
        const nodesFull = nodes >= CULTIVATION_NODES_PER_TIER;
        const nextNodeMinLv = !nodesFull ? cultivationNodeMinLevel(progress.breakthroughTier, nodes) : minBreakLv;
        const xiuweiHave = player.currencies?.xiuwei ?? 0;
        return (
          <div className="flex flex-wrap items-center justify-between gap-2 border-y border-white/[0.08] bg-white/[0.02] px-3 py-2 text-xs">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
              <span className="text-stone-300">
                {realm} <b className="font-mono text-amber-200">{nodes}/{CULTIVATION_NODES_PER_TIER}</b> 重
              </span>
              <span className="font-mono text-muted-foreground">
                修为 <b className="text-amber-100">{xiuweiHave}</b>
              </span>
            </div>
            <span className="font-mono text-[10px] text-stone-400">
              {nodesFull
                ? progress.level >= minBreakLv
                  ? '已达破境等级 · 返回仙途破境'
                  : `待 Lv.${minBreakLv} 破境`
                : progress.level >= nextNodeMinLv
                  ? `已达启脉等级 · 可回仙途冲 ${nodes + 1} 重`
                  : `待 Lv.${nextNodeMinLv} 启 ${nodes + 1} 重`}
            </span>
          </div>
        );
      })() : owned ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-y border-white/[0.08] bg-white/[0.02] px-3 py-2 text-[11px] text-stone-300">
          <span>
            ✦ 全队同享 · 与主角同步 <b className="font-mono text-amber-200">{realm} {nodes}/{CULTIVATION_NODES_PER_TIER} 重 · Lv.{progress.level}</b>（免重复耗修为）
          </span>
          <span className="font-mono text-[10px] text-stone-400">主角在「仙途」冲重/破境即全队同享</span>
        </div>
      ) : null}

      {/* 统一流金底线二级页签（去旧灰色四格框） */}
      <nav className="flex items-center gap-1 border-b border-white/[0.08]" aria-label="角色详情分页">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setTab(t.id);
              onTabChange?.(t.id);
              if (t.id !== 'gear') {
                setPickingSlot(null);
                setPreviewItemId(null);
                setSlotPopup(false);
                onDesktopInspect?.(null);
              }
            }}
            className={cn(
              'border-b-2 px-4 py-2 text-xs font-medium transition',
              activeTab === t.id
                ? 'border-amber-400 text-amber-100'
                : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            {t.label}
            {t.id === 'skill' && owned && progress.star < starCap && (progress.cardShards ?? 0) >= starShardCost(progress.star) ? (
              <span className="ml-1 text-[10px] font-semibold text-amber-300">●可升星</span>
            ) : t.id === 'skill' && pendingBranchStars.length > 0 ? ' ·待选' : ''}
            {t.id === 'realm' && owned && btPrev?.ready ? ' ·破' : ''}
          </button>
        ))}
      </nav>

      <div className="min-h-0 flex-1">
        {activeTab === 'stats' && (
          <div className="flex h-full min-h-0 flex-col gap-2 overflow-hidden">
            <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto overscroll-contain pr-0.5">
              <div className="grid grid-cols-3 gap-1.5">
                {gearMains.map((row) => (
                  <div
                    key={row.label}
                    className="flex flex-col rounded-xl border border-border/70 bg-card/50 px-2.5 py-1.5"
                  >
                    <span className="text-[10px] text-muted-foreground">{row.label}</span>
                    <strong className="font-mono text-base tabular-nums leading-tight">
                      {row.value}
                    </strong>
                  </div>
                ))}
              </div>
              {(() => {
                const skillProf = evaluateUnitSkillProfile(player, templateId);
                const aspectMult = evaluateUnitSoulAspectFactor(player, templateId);
                return (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/20 bg-amber-500/[0.04] px-2.5 py-1.5 text-[11px]">
                    <span className="text-stone-300">
                      绝技效能【{skillProf.skillName}】
                    </span>
                    <span className="font-mono text-amber-200 tabular-nums">
                      战力系数 ×{skillProf.factor.toFixed(2)}
                      {skillProf.starSkillGainPct > 0 ? `（升星+${Math.round(skillProf.starSkillGainPct * 100)}%）` : ''}
                      {aspectMult > 1 ? ` · 法相 ×${aspectMult.toFixed(2)}` : ''}
                    </span>
                  </div>
                );
              })()}
              <div className="grid grid-cols-3 gap-1">
                {secondaryRows.map((row) => (
                  <div
                    key={row.label}
                    className="flex items-baseline justify-between rounded-lg border border-border/60 bg-card/40 px-2 py-1 text-[11px]"
                  >
                    <TermLabel label={row.label} className="text-muted-foreground"
                      localNote={row.label === '坚韧' ? tenacityNote(row.rating) : undefined} />
                    <strong className="tabular-nums">{Math.round(row.pct * 100)}%</strong>
                  </div>
                ))}
              </div>
              <details className="rounded-xl border border-border/50 bg-card/30 px-2.5 py-1.5">
                <summary className="cursor-pointer select-none text-[11px] text-muted-foreground hover:text-amber-200">
                  展开稀有战斗属性（{rareRows.length} 项）▾
                </summary>
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {rareRows.map((row) => (
                    <div
                      key={row.label}
                      className={cn(
                        'flex min-w-[4.25rem] items-baseline justify-between gap-1.5 rounded-lg border px-2 py-1 text-[10px]',
                        row.active
                          ? 'border-amber-700/40 bg-card/50'
                          : 'border-dashed border-border/40 text-muted-foreground/60',
                      )}
                    >
                      <TermLabel label={row.label} />
                      <strong className="tabular-nums">{row.text}</strong>
                    </div>
                  ))}
                </div>
              </details>
            </div>

            <div className="shrink-0 space-y-1.5 border-t border-border/50 pt-2">
              {!owned ? (
                <div className="rounded-xl border border-dashed border-border/70 bg-card/40 px-3 py-3 text-center">
                  <p className="text-sm text-muted-foreground">未获得 · 可预览技能与职能</p>
                  {onGoGacha ? (
                    <button
                      type="button"
                      onClick={() => onGoGacha()}
                      className="mt-2 rounded-full border border-primary/45 bg-primary/15 px-4 py-1.5 text-sm text-primary"
                    >
                      去寻访
                    </button>
                  ) : (
                    <p className="mt-1.5 text-[11px] text-stone-400">完成首趟秘境后开启道友寻访</p>
                  )}
                </div>
              ) : (
                <>
                  {pendingBranchStars.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => {
                        setFocusBranchStar(pendingBranchStars[0] ?? null);
                        setTab('skill');
                      }}
                      className="w-full rounded-xl border border-primary/45 bg-primary/15 px-3 py-2 text-left text-sm text-primary hover:brightness-110"
                    >
                      星章分支待选 · ★{pendingBranchStars.join('、★')} → 技能页
                    </button>
                  ) : null}
                        {levelTrack && levelPrev ? (() => {
                          const nextExp = expToNextLevel(progress.level, progress.breakthroughTier);
                          return (
                          <div className="space-y-1.5">
                            <div
                              className={cn(
                                'w-full rounded-xl border px-3 py-1.5 text-left',
                                'border-border/60 bg-card/40',
                              )}
                            >
                              <div className="flex flex-wrap items-baseline justify-between gap-2">
                                <strong className="font-display text-[15px]">
                                  全队同享等级 · Lv.{progress.level}
                                </strong>
                                <span className="font-mono text-[11px] text-muted-foreground">
                                  {overLv > 0
                                    ? `压境 +${overLv}（破境凝底蕴 +${foundationPending}%）`
                                    : `破境门槛 Lv.${minBreakLv} · 升级经验 ${progress.exp}/${nextExp}`}
                                </span>
                              </div>
                              <p className="resource-with-label mt-0.5 text-[11px] text-muted-foreground">
                                <ResourceArt itemId="exp_pill_2" preset={preset} />
                                全队共享主角等级且永不封顶{foundationSaved > 0 ? ` · 已凝永久底蕴 +${foundationSaved}%` : ''}
                              </p>
                              <Progress
                                value={growthPct(progress.exp, nextExp)}
                                className="mt-1.5 h-1"
                              />
                            </div>
                          </div>
                          );
                        })() : null}
                  {import.meta.env.DEV && typeof window !== 'undefined' && window.location.search.includes('debug=1') ? (
                    <details className="rounded-lg border border-border/50 bg-card/20 px-2 py-1">
                      <summary className="cursor-pointer font-mono text-[10px] text-muted-foreground">
                        调试
                      </summary>
                      <div className="mt-1 flex flex-wrap gap-1.5 pb-1">
                        <button
                          type="button"
                          className="rounded border border-border px-2 py-0.5 text-[11px]"
                          onClick={() =>
                            setPlayer((p) => {
                              const materials = { ...(p.materials ?? {}) };
                              materials.exp_pill_1 = (materials.exp_pill_1 ?? 0) + 5;
                              materials.exp_pill_2 = (materials.exp_pill_2 ?? 0) + 2;
                              return { ...p, materials };
                            })
                          }
                        >
                          +培元丹
                        </button>
                        <button
                          type="button"
                          className="rounded border border-border px-2 py-0.5 text-[11px]"
                          onClick={() => setPlayer((p) => grantCurrency(p, 'xiuwei', 50))}
                        >
                          +修为
                        </button>
                      </div>
                    </details>
                  ) : null}
                </>
              )}
            </div>
          </div>
        )}

        {activeTab === 'realm' && template.isHero && (() => {
          const effNodes = nodes;
          const unlockedNodes = maxUnlockedCultivationNodes(progress.level, progress.breakthroughTier);
          const curPow = displayCharacterPower(player, templateId);
          const canTryBreak =
            !isMaxRealm(progress.breakthroughTier) &&
            effNodes >= CULTIVATION_NODES_PER_TIER;
          const simProg = canTryBreak
            ? {
                ...progress,
                breakthroughTier: progress.breakthroughTier + 1,
                cultivationNodes: 0,
              }
            : {
                ...progress,
                cultivationNodes: Math.min(CULTIVATION_NODES_PER_TIER, effNodes + 1),
              };
          const simPlayer: PlayerState = {
            ...player,
            roster: { ...player.roster, [templateId]: simProg },
          };
          const realmPowerDelta = Math.max(0, displayCharacterPower(simPlayer, templateId) - curPow);
          return (
          <div className="flex h-full min-h-0 flex-col overflow-hidden">
            <RealmMeridian
              templateId={templateId}
              currentTier={progress.breakthroughTier}
              level={progress.level}
              filled={effNodes}
              unlockedNodes={unlockedNodes}
              cultivateReady={Boolean(owned && cultivatePrev?.ready)}
              breakthroughReady={Boolean(owned && btPrev?.ready)}
              hint={realmHint}
              xiuwei={player.currencies?.xiuwei ?? 0}
              preview={previewCultivationStep(player, templateId)}
              powerDelta={realmPowerDelta}
              unlockedPerks={btRows.unlocked}
              nextPerk={btRows.next}
              owned={owned}
              onCultivate={() => run('cultivate')}
              onBreakthrough={() => run('breakthrough')}
              onGoGacha={onGoGacha}
            />
          </div>
          );
        })()}

        {activeTab === 'skill' && skill && (
          <div className="h-full min-h-0">
            <SkillManual
              skill={skill}
              specLabel={spec?.label}
              currentStar={progress.star}
              starCap={starCap}
              rows={starTrackRows}
              pendingStars={pendingBranchStars}
              focusStar={focusBranchStar}
              respecCost={respecCost}
              owned={owned}
              starReady={Boolean(starPrev?.ready)}
              starCostLine={starPrev?.costLine.replace(/ · 可兑碎片.*$/, '') ?? ''}
              starEffectLine={starPrev?.effectLine ?? ''}
              starPct={starPrev ? growthPct(starPrev.current, starPrev.need) : 0}
              exchangeReady={false}
              exchangeHint=""
              onPickBranch={pickBranch}
              onStarUp={() => run('star')}
              onExchange={() => {}}
              onGoGacha={onGoGacha}
            />
          </div>
        )}

        {activeTab === 'gear' && (
          <div className="space-y-4">
            <MedicChoice player={player} setPlayer={setPlayer} member={templateId} />

            {/* 紧凑 5 主属性 + 次属性单条（移动端展开换装槽位时自动折叠，确保候选装备一屏可见） */}
            <div className={pickingSlot ? 'hidden sm:block' : ''}>
              <CompactGearStatRibbon
                mains={gearMains}
                ratings={gearRatings}
                rares={rareRows}
                bonus={bonus}
              />
            </div>

            {/* 六脉佩装盘：舒展 2×3 槽位矩阵 */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-amber-200/85">六脉佩装</span>
                {(() => {
                  const morphId = player.characterMorphs?.[templateId];
                  const morphDef = morphId ? MORPH_DEFS[morphId] : undefined;
                  if (!morphDef && (player.morphStones ?? []).length === 0) return null;
                  return (
                    <button
                      type="button"
                      onClick={() => {
                        setShowMorphPicker(true);
                        setPickingSlot(null);
                        setPreviewItemId(null);
                        setSlotPopup(false);
                        onDesktopInspect?.(null);
                      }}
                      className="text-[11px] text-emerald-300 hover:underline"
                    >
                      {morphDef ? `形态 · ${morphDef.name}` : '绑定形态石 →'}
                    </button>
                  );
                })()}
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {GEAR_ALL_SIX.map((s) => renderSlot(s))}
              </div>
            </div>

            {(() => {
              const wornLegacy = LEGACY_EXTRA_SLOTS.filter((s) => {
                const eqId = player.characterEquip?.[templateId]?.[s];
                return Boolean(eqId) && !eqId!.startsWith('kit_');
              });
              if (!wornLegacy.length) return null;
              return (
                <div className="flex flex-wrap items-center justify-between gap-2 border-y border-amber-400/20 bg-amber-500/[0.05] px-3 py-2 text-xs">
                  <span className="text-[11px] text-amber-200/90">
                    旧版 12 槽遗留 {wornLegacy.length} 件
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const res = consolidateGearToCoreSixSlots(player);
                      if (res.ok) setPlayer(res.state);
                      notice(res.message);
                    }}
                    className="btn-jade btn-jade--gold px-2.5 py-1 text-[11px]"
                  >
                    一键归并至 {CORE_EQUIP_SLOTS.length} 核槽
                  </button>
                </div>
              );
            })()}

            {(pickingSlot || showMorphPicker) ? (
              <div className="space-y-2 border-t border-amber-400/25 pt-3">
                {pickingSlot ? (
                  <>
                    <div className="flex items-center justify-between">
                      <div className="flex items-baseline gap-2">
                        <strong className="text-xs font-semibold text-amber-100">
                          更换 · {SLOT_NAMES[pickingSlot]}
                        </strong>
                        <span className="text-[11px] text-muted-foreground">点装备对比穿戴</span>
                      </div>
                      <button
                        type="button"
                        className="text-xs text-muted-foreground hover:text-amber-200"
                        onClick={() => {
                          setPickingSlot(null);
                          setPreviewItemId(null);
                          setSlotPopup(false);
                          onDesktopInspect?.(null);
                        }}
                      >
                        收起 ✕
                      </button>
                    </div>
                    <div className="max-h-56 overflow-y-auto overscroll-contain">
                      {candidates.filter((it) => it.id !== charEquipMap[pickingSlot]).length === 0 ? (
                        <p className="py-2 text-xs text-muted-foreground">行囊中没有可换的同槽装备</p>
                      ) : (
                        <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-7">
                          {candidates
                            .filter((it) => it.id !== charEquipMap[pickingSlot])
                            .map((item) => {
                            const worn = charEquipMap[pickingSlot] === item.id;
                            const blocked = wearBlockedReason(item, progress.breakthroughTier, progress.level);
                            const previewing = previewItemId === item.id;
                            const setKey = item.setId
                              ? (resolveSetId(item.setId) ?? item.setId)
                              : undefined;
                            const previewEquipped = EQUIP_SLOTS.map((s) => {
                              const id = s === pickingSlot ? item.id : charEquipMap[s];
                              return id ? itemById(player, id) : undefined;
                            }).filter(Boolean) as Equipment[];
                            const setCounts = countEquippedSets(
                              previewEquipped.map((it) => it.setId),
                            );
                            const isUpgrade = !blocked && Boolean(candidateFits.get(item.id)?.safeReferenceUpgrade);
                            return (
                              <Popover.Root
                                key={item.id}
                                modal={false}
                                open={!isCompactMobile && !onDesktopInspect && previewing}
                                onOpenChange={(next) => {
                                  if (!next) {
                                    setPreviewItemId((cur) => (cur === item.id ? null : cur));
                                  }
                                }}
                              >
                                <Popover.Anchor asChild>
                                  <div className="min-w-0 w-full">
                                    <EquipBagCell
                                      item={item}
                                      preset={preset}
                                      selected={previewing}
                                      worn={worn}
                                      blocked={Boolean(blocked)}
                                      showUpgradeArrow={isUpgrade}
                                      powerScale={displayPowerScale}
                                      unseen={isItemUnseen(player, item.id)}
                                      onSelect={() => {
                                        if (blocked) {
                                          setPlayer((p) => markItemSeen(p, item.id));
                                          notice(blocked);
                                          return;
                                        }
                                        setPlayer((p) => markItemSeen(p, item.id));
                                        setSlotPopup(false);
                                        const nextPreview = previewing ? null : item.id;
                                        setPreviewItemId(nextPreview);
                                        onDesktopInspect?.(
                                          nextPreview ? { slot: pickingSlot, itemId: item.id, mode: 'candidate' } : null,
                                        );
                                      }}
                                    />
                                  </div>
                                </Popover.Anchor>
                                <EquipPopoverContent
                                  rarity={item.rarity}
                                  side="bottom"
                                  align="center"
                                  footer={
                                    <div className="border-t border-border/50 px-2.5 py-2">
                                      {blocked ? (
                                        <p className="text-center font-mono text-[11px] text-rose-800/90">
                                          {blocked}
                                        </p>
                                      ) : worn ? (
                                        <p className="text-center font-mono text-[11px] text-muted-foreground">
                                          当前穿戴
                                        </p>
                                      ) : (
                                        <button
                                          type="button"
                                          className="w-full rounded-md border border-primary/50 bg-primary/15 py-1.5 text-sm text-primary"
                                          onClick={() => {
                                            setPlayer((p) =>
                                              equipItem(
                                                markItemSeen(p, item.id),
                                                item.id,
                                                templateId,
                                              ),
                                            );
                                            setPreviewItemId(null);
                                            setSlotPopup(false);
                                            setPickingSlot(null);
                                          }}
                                        >
                                          穿上
                                        </button>
                                      )}
                                    </div>
                                  }
                                >
                                  <EquipmentFitPanel player={player} item={item} target={templateId} />
                                  <EquipTooltip
                                    compact
                                    item={item}
                                    preset={preset}
                                    powerScale={unitPowerScale}
                                    setPieceCount={
                                      setKey ? (setCounts.get(setKey) ?? 0) : undefined
                                    }
                                  />
                                </EquipPopoverContent>
                                {isCompactMobile && previewing && typeof document !== 'undefined'
                                  ? createPortal(
                                      <div
                                        role="dialog"
                                        aria-modal="true"
                                        aria-label="装备检视"
                                        className="fixed inset-0 z-[95] flex items-end justify-center bg-black/75 p-2.5 backdrop-blur-sm lg:hidden"
                                        onClick={() => setPreviewItemId(null)}
                                      >
                                        <div
                                          onClick={(e) => e.stopPropagation()}
                                          className="flex max-h-[84vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-amber-400/35 bg-[#0c1820] shadow-2xl"
                                        >
                                          <header className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 px-3.5 py-2.5">
                                            <strong className="font-display text-sm text-amber-100">装备检视</strong>
                                            <button
                                              type="button"
                                              onClick={() => setPreviewItemId(null)}
                                              className="btn-subtle min-h-[34px] px-2.5 py-1 text-xs"
                                            >
                                              关闭
                                            </button>
                                          </header>
                                          <div className="relative flex min-h-0 flex-1 flex-col">
                                            <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-7 pt-2.5">
                                              <EquipmentFitPanel player={player} item={item} target={templateId} />
                                              <EquipTooltip
                                                item={item}
                                                preset={preset}
                                                powerScale={unitPowerScale}
                                                setPieceCount={
                                                  setKey ? (setCounts.get(setKey) ?? 0) : undefined
                                                }
                                              />
                                            </div>
                                            {(item.affixes.length + (item.conditions?.length ?? 0) + (item.rareAffixes?.length ?? 0) + (item.effectAffixId ? 1 : 0)) > 2 ? (
                                              <div
                                                aria-hidden="true"
                                                className="pointer-events-none absolute inset-x-0 bottom-0 flex h-6 items-end justify-center bg-gradient-to-t from-[#0c1820] via-[#0c1820]/85 to-transparent pb-0.5"
                                              >
                                                <span className="font-mono text-[9px] text-amber-200/75">↓ 可下滑查看完整词缀</span>
                                              </div>
                                            ) : null}
                                          </div>
                                          <footer className="flex shrink-0 items-center gap-2 border-t border-white/12 bg-[#0a151c]/98 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2.5">
                                            <button
                                              type="button"
                                              className="btn-subtle min-h-[38px] flex-1 py-2 text-xs text-stone-200"
                                              onClick={() => setPreviewItemId(null)}
                                            >
                                              暂不更换
                                            </button>
                                            {!blocked && !worn ? (
                                              <button
                                                type="button"
                                                className="btn-gilt min-h-[38px] flex-1 py-2 text-xs font-semibold"
                                                onClick={() => {
                                                  setPlayer((p) =>
                                                    equipItem(
                                                      markItemSeen(p, item.id),
                                                      item.id,
                                                      templateId,
                                                    ),
                                                  );
                                                  setPreviewItemId(null);
                                                  setSlotPopup(false);
                                                  setPickingSlot(null);
                                                }}
                                              >
                                                ✦ 穿上此灵器
                                              </button>
                                            ) : null}
                                          </footer>
                                        </div>
                                      </div>,
                                      document.body,
                                    )
                                  : null}
                              </Popover.Root>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex items-center justify-between">
                      <strong className="text-xs font-semibold text-amber-100">形态石</strong>
                      <button
                        type="button"
                        className="text-xs text-muted-foreground hover:text-amber-200"
                        onClick={() => setShowMorphPicker(false)}
                      >
                        收起 ✕
                      </button>
                    </div>
                    <MorphStoneSection
                      player={player}
                      templateId={templateId}
                      setPlayer={setPlayer}
                      notice={notice}
                      showMorphPicker
                      setShowMorphPicker={setShowMorphPicker}
                    />
                  </>
                )}
              </div>
            ) : owned ? (
              <section className="space-y-2 border-t border-white/[0.08] pt-3">
                <header className="flex items-center justify-between text-xs">
                  <span className="font-medium text-stone-300">行囊候补装备</span>
                  <span className="text-[11px] text-muted-foreground">点任一装备即时比较</span>
                </header>
                {spareItems.length > 0 ? (
                  <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-8">
                    {spareItems.slice().reverse().map((item) => {
                      const blocked = wearBlockedReason(item, progress.breakthroughTier, progress.level);
                      const isUpgrade = !blocked && Boolean(fitReader(item.id)?.safeReferenceUpgrade);
                      return (
                        <div key={item.id}>
                          <EquipBagCell
                            item={item}
                            preset={preset}
                            blocked={Boolean(blocked)}
                            showUpgradeArrow={isUpgrade}
                            powerScale={displayPowerScale}
                            onSelect={() => {
                              openSlot(item.slot);
                              setPreviewItemId(item.id);
                              setSlotPopup(false);
                              onDesktopInspect?.({ slot: item.slot, itemId: item.id, mode: 'candidate' });
                            }}
                          />
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">暂无闲置装备，探秘境可获新器。</p>
                )}
              </section>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}

type CharacterListProps = {
  player: PlayerState;
  onOpen: (templateId: string) => void;
  onOpenFormation: () => void;
  onNotice?: (msg: string) => void;
};

function FilterChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'shrink-0 rounded-md border px-1.5 py-0.5 font-mono text-[10px] leading-none transition',
        active
          ? 'border-primary/50 bg-primary/15 text-primary'
          : 'border-border/60 text-muted-foreground',
      )}
    >
      {children}
    </button>
  );
}

/** 伙伴列表：名录印格，全池密排 */
export function CharacterList({
  player,
  onOpen,
  onOpenFormation,
  onNotice,
}: CharacterListProps) {
  const notice = onNotice ?? (() => undefined);
  const [ownFilter, setOwnFilter] = useState<'all' | 'owned' | 'missing'>('owned');
  const [roleFilter, setRoleFilter] = useState<Role | 'all'>('all');
  const [rarityFilter, setRarityFilter] = useState<Rarity | 'all'>('all');

  const filterTemplates = (list: typeof UNIT_TEMPLATES) => {
    let out = [...list];
    if (ownFilter === 'owned') out = out.filter((t) => isOwned(player, t.id));
    if (ownFilter === 'missing') out = out.filter((t) => !isOwned(player, t.id));
    if (roleFilter !== 'all') out = out.filter((t) => t.role === roleFilter);
    if (rarityFilter !== 'all') out = out.filter((t) => t.rarity === rarityFilter);
    out.sort((a, b) => compareRosterTemplates(a, b, player));
    return out;
  };

  const roster = useMemo(() => filterTemplates(UNIT_TEMPLATES), [player, ownFilter, roleFilter, rarityFilter]);

  const rosterOwned = useMemo(
    () =>
      ownFilter === 'all'
        ? filterTemplates(UNIT_TEMPLATES.filter((t) => isOwned(player, t.id)))
        : [],
    [player, ownFilter, roleFilter, rarityFilter],
  );

  const rosterMissing = useMemo(
    () =>
      ownFilter === 'all'
        ? filterTemplates(UNIT_TEMPLATES.filter((t) => !isOwned(player, t.id)))
        : [],
    [player, ownFilter, roleFilter, rarityFilter],
  );

  const ownedCount = UNIT_TEMPLATES.filter((t) => isOwned(player, t.id)).length;
  const formationCount = Object.keys(player.formation).length;

  const rolesInPool = useMemo(() => {
    const set = new Set(UNIT_TEMPLATES.map((t) => t.role));
    return [...set];
  }, []);

  return (
    <div className="console-roster space-y-2 pb-3">
      <header className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="font-display text-lg leading-none tracking-wide">名录</h2>
          <p className="mt-1 font-mono text-[10px] tabular-nums text-muted-foreground">
            {ownedCount}/{UNIT_TEMPLATES.length}
            {' · '}修为 {player.currencies?.xiuwei ?? 0}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => notice('可在底栏【道藏】查看完整 20 共鸣、6 启迪与 72 名宿法相图鉴。')}
            className="rounded-md border border-primary/35 bg-primary/10 px-2 py-1 font-mono text-[10px] text-primary"
          >
            道藏图鉴
          </button>
          <button
            type="button"
            onClick={onOpenFormation}
            className="rounded-md border border-primary/45 bg-primary/15 px-2.5 py-1 font-mono text-[10px] text-primary"
          >
            布阵 {formationCount}/{MAX_PARTY_SIZE}
          </button>
        </div>
      </header>

      <div className="flex flex-nowrap gap-1 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {(
          [
            ['all', '全部'],
            ['owned', '已有'],
            ['missing', '未获'],
          ] as const
        ).map(([id, label]) => (
          <FilterChip key={id} active={ownFilter === id} onClick={() => setOwnFilter(id)}>
            {label}
          </FilterChip>
        ))}
        <span className="mx-0.5 w-px shrink-0 self-stretch bg-border/60" />
        <FilterChip active={roleFilter === 'all'} onClick={() => setRoleFilter('all')}>
          全职能
        </FilterChip>
        {rolesInPool.map((role) => (
          <FilterChip
            key={role}
            active={roleFilter === role}
            onClick={() => setRoleFilter(role)}
          >
            {roleLabel(role)}
          </FilterChip>
        ))}
        <span className="mx-0.5 w-px shrink-0 self-stretch bg-border/60" />
        <FilterChip active={rarityFilter === 'all'} onClick={() => setRarityFilter('all')}>
          品
        </FilterChip>
        {(['legendary', 'epic', 'rare', 'common'] as const).map((r) => (
          <FilterChip
            key={r}
            active={rarityFilter === r}
            onClick={() => setRarityFilter(r)}
          >
            {RARITY_LABELS[r]}
          </FilterChip>
        ))}
      </div>

      <p className="font-mono text-[9px] text-muted-foreground/90">
        {ownFilter === 'missing'
          ? '未获得 · 按品级'
          : ownFilter === 'owned'
            ? '已有 · 战力高在前'
            : '已有在上 · 战力序 · 未获按品级'}
      </p>

      {(() => {
        const renderGrid = (list: typeof roster, keyPrefix: string) => (
          <div
            key={keyPrefix}
            className="console-roster-list"
          >
            {list.map((t) => {
              const owned = isOwned(player, t.id);
              const progress = getProgress(player, t.id);
              const onField = player.formation[t.id] != null;
              const power = owned ? displayCharacterPower(player, t.id) : 0;
              const realm = owned ? breakthroughLabel(progress.breakthroughTier) : RARITY_LABELS[t.rarity];
              const title = owned
                ? `${t.name} · ${realm} · Lv${progress.level} · ★${progress.star} · 战力 ${formatPower(power)}${onField ? ' · 出战' : ''}`
                : `${t.name} · ${RARITY_LABELS[t.rarity]} · ${roleLabel(t.role)} · 预览`;
              return (
                <button
                  key={t.id}
                  type="button"
                  title={title}
                  onClick={() => onOpen(t.id)}
                  className={cn(
                    'console-roster-row relative flex min-h-[3.55rem] w-full items-center justify-between border-b border-border px-3 py-2 transition',
                    rarityFrame(t.rarity),
                    !owned && rarityFrameLocked(t.rarity),
                    onField && 'ring-1 ring-primary/70',
                    'hover:brightness-110',
                  )}
                >
                  {onField ? (
                    <span className="absolute right-0.5 top-0.5 size-1.5 rounded-full bg-primary shadow-[0_0_6px_rgba(226,160,74,0.7)]" />
                  ) : null}
                  <span
                    className={cn(
                      'min-w-0 truncate text-left font-display text-sm',
                      owned ? rarityNameTone(t.rarity) : 'text-muted-foreground',
                    )}
                  >
                    {t.isHero ? '★' : ''}
                    {t.name}
                  </span>
                  <span className="ml-3 shrink-0 text-right font-mono text-[11px] leading-snug text-muted-foreground">
                    {owned ? (
                      <>
                        Lv{progress.level} · ★{progress.star}
                        <span className="text-foreground/75"> · {formatPower(power)}</span>
                      </>
                    ) : (
                      <>
                        {realm}
                        <span className="opacity-80"> · {roleLabel(t.role)}</span>
                      </>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        );

        if (ownFilter === 'all') {
          return (
            <div className="space-y-3">
              {rosterOwned.length > 0 ? (
                <section>
                  <p className="mb-1.5 font-mono text-[9px] tracking-[0.12em] text-teal-800/75">
                    已有 · {rosterOwned.length}
                  </p>
                  {renderGrid(rosterOwned, 'owned')}
                </section>
              ) : null}
              {rosterMissing.length > 0 ? (
                <section>
                  <p className="mb-1.5 font-mono text-[9px] tracking-[0.12em] text-muted-foreground">
                    未获得 · {rosterMissing.length}
                  </p>
                  {renderGrid(rosterMissing, 'missing')}
                </section>
              ) : null}
            </div>
          );
        }

        return renderGrid(roster, 'single');
      })()}

      {roster.length === 0 ? (
        <p className="text-center text-sm text-muted-foreground">没有符合筛选的伙伴</p>
      ) : null}
    </div>
  );
}
