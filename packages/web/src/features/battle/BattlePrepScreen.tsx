import {
  ENCOUNTERS,
  realityView,
  SLOT_NAMES,
  battlePressure,
  chapterBattlePressure,
  ch1EliteGateActive,
  gearDungeonBattlePressure,
  gearSquadOptions,
  getGearDungeon,
  hasOwnedRareCompanion,
  hasRareCompanionOnField,
  buildPlayerParty,
  createBattle,
  createBattleDisplayOpts,
  currentChapterBattleContext,
  encounterDisplayTier,
  getDungeon,
  isGearDungeonId,
  resolveWorldPreset,
  tGearDungeonName,
  getEncounterModifier,
  getFormationResonance,
  MAX_PARTY_SIZE,
  pressureForDungeon,
  staminaCostForDungeon,
  type BattleState,
  type DungeonId,
  type PlayerState,
  formationTacticalHints,
  shieldTacticalHint,
  formationPressure,
  buildTowerBattle,
  getTowerFloor,
  towerStage,
  unitCombatTools,
  activeRegionChallenge,
  regionChallengeDetails,
  buildRegionBattle,
  getStaminaView,
  canRehearseHunt, huntOpening, discipleName, discipleHint, discipleExposure,
  huntMutation, mutationTarget, type HuntMutationId,
  isDangerEntryBoss,
  dangerEntryAdvice,
  huntMatchup,
  gearDungeonChoiceBrief,
  placeUnit,
  TWIN, GEAR_TIER_LABELS, knowsTwin, hasTrait,
  prepareHuntTraits, supportsHuntTraits, wildTactics, WILD, activeField, FIELDS,
  prepareEnemyWeaponSpirit,
  MIRROR_BAIT_BONUS_DROP_CHANCE,
  formatStat,
  runAutoBattle,
  summarizeBattle,
} from '@moyu/game-core';
import { useMemo, useState } from 'react';
import { MirrorSwitch, FieldSwitch } from '@/components/game/MirrorHunt';
import { DangerEntryBrief } from './DangerEntryBrief';
import { FormationEditor } from '../character/FormationEditor';
import { TeamPresetBar } from '../character/TeamPresetBar';
import { BattlePrepBrief } from './BattlePrepBrief';
import { BagTrialPanel } from './BagTrialPanel';
import { BattleGridEnemyOnly } from './BattleGrid';
import { cn } from '@/lib/utils';
import { ScavengeInfo } from '@/components/game/ScavengeInfo';
import { TwinPanel } from '@/components/game/TwinPanel';
import { rememberMirror } from '@moyu/game-core';

export type BattlePrepKind = 'dungeon' | 'chapter';

export type BattlePrepConfig = {
  mirror?: boolean;
  mirrorBait?: boolean;
  huntMutation?: HuntMutationId;
  challenge?: true;
  scavenge?: boolean;
  kind: BattlePrepKind;
  dungeonId: DungeonId;
  encounterIndex: number;
};

type BattlePrepScreenProps = {
  player: PlayerState;
  setPlayer: React.Dispatch<React.SetStateAction<PlayerState>>;
  config: BattlePrepConfig;
  pushNotice: (msg: string) => void;
  onBack: () => void;
  onConfirmStart: (preview: BattleState, scavenge: boolean, mirror: boolean, mirrorBait: boolean) => void;
};

function battleSeed(player: PlayerState, kind: BattlePrepKind): number {
  return kind === 'chapter' ? player.seed + player.wins + 1000 : player.seed + player.wins;
}

function battlePressureFor(
  player: PlayerState,
  kind: BattlePrepKind,
  dungeonId: DungeonId,
): number {
  const chapter = player.chapterCleared ?? 0;
  if (kind === 'chapter') {
    return chapterBattlePressure(player);
  }
  if (isGearDungeonId(dungeonId)) {
    return gearDungeonBattlePressure(dungeonId);
  }
  return battlePressure(chapter, pressureForDungeon(dungeonId));
}

export function buildPreparedBattle(
  player: PlayerState,
  config: BattlePrepConfig,
  encounterIndex: number,
): BattleState | null {
  const party = buildPlayerParty(player);
  if (party.length === 0) return null;
  if (config.kind === 'chapter' && player.regionChallenge) return buildRegionBattle(player);
  if (config.dungeonId === 'tower' && config.kind === 'dungeon') return buildTowerBattle(player);
  const seed = battleSeed(player, config.kind);
  const hunt = config.kind === 'dungeon' ? huntOpening(player, config.dungeonId, config) : undefined;
  const index = hunt?.retryIndex ?? encounterIndex;
  const displayContext =
    config.kind === 'dungeon'
      ? { dungeonId: config.dungeonId, battleSeed: seed }
      : undefined;
  const battle = createBattle(party, seed, index, {
    mixed: hunt?.mixed,
    encounterModifierIds: hunt?.retryModifiers,
    pressure: battlePressureFor(player, config.kind, config.dungeonId),
    rollEncounterModifiers: true,
    ...(config.kind === 'dungeon' ? gearSquadOptions(config.dungeonId) : {}),
    ...createBattleDisplayOpts(player, index, displayContext),
  });
  if (config.mirrorBait && config.kind === 'dungeon' && isGearDungeonId(config.dungeonId) &&
      getGearDungeon(config.dungeonId)?.tier === 'normal') {
    prepareEnemyWeaponSpirit(player, battle);
  }
  return battle;
}

export function BattlePrepScreen({
  player,
  setPlayer,
  config,
  pushNotice,
  onBack,
  onConfirmStart,
}: BattlePrepScreenProps) {
  const encounter = ENCOUNTERS[config.encounterIndex];
  const hunt = config.kind === 'dungeon' ? huntMatchup(config.dungeonId) : undefined;
  const gear = config.kind === 'dungeon' && getGearDungeon(config.dungeonId);
  const buildBrief = config.kind === 'dungeon' ? gearDungeonChoiceBrief(player, config.dungeonId) : undefined;
  const partyCount = Object.keys(player.formation).length;
  const chapterWave =
    config.kind === 'chapter' ? currentChapterBattleContext(player) : null;
  const regional = config.kind === 'chapter' ? activeRegionChallenge(player) : null;
  const regionalDetails = regional ? regionChallengeDetails(player, regional) : null;
  const prepSeed = battleSeed(player, config.kind);
  const prepDisplayContext =
    config.kind === 'dungeon'
      ? { dungeonId: config.dungeonId, battleSeed: prepSeed }
      : undefined;
  const encounterDisplayName = regionalDetails?.title ?? (encounter
    ? createBattleDisplayOpts(player, config.encounterIndex, prepDisplayContext)
        .encounterDisplayName ?? encounter.name
    : '');
  const tower = config.dungeonId === 'tower' ? towerStage(getTowerFloor(player)) : null;

  const [altered, setAltered] = useState(Boolean(config.mirror));
  const [baited, setBaited] = useState(Boolean(config.mirrorBait));
  const [trial, setTrial] = useState<{ preview: BattleState; won: boolean; text: string }>();
  const preview = useMemo(
    () => (encounter ? buildPreparedBattle(player, {...config,mirror:altered, mirrorBait:baited}, config.encounterIndex) : null),
    [player, config, encounter, altered, baited],
  );
  const tacticalHints = preview ? formationTacticalHints(preview) : [];
  const shieldHint = preview ? shieldTacticalHint(preview) : undefined;
  const entryAdvice = preview && isDangerEntryBoss(regional) ? dangerEntryAdvice(player, preview) : null;

  const modifierNames =
    preview?.encounterModifierIds
      ?.map((id) => getEncounterModifier(id)?.label)
      .filter((l): l is string => Boolean(l)) ?? [];

  const resonanceNames =
    preview?.formationResonanceIds
      ?.map((id) => getFormationResonance(id)?.label)
      .filter((l): l is string => Boolean(l)) ?? [];

  const staminaCost =
    config.kind === 'dungeon' ? staminaCostForDungeon(config.dungeonId) : regionalDetails?.stamina ?? 0;
  const preset = resolveWorldPreset(player);
  const dungeonLabel =
    config.kind === 'chapter'
      ? regional ? '地区挑战' : '旧路线战斗'
      : isGearDungeonId(config.dungeonId)
        ? tGearDungeonName(config.dungeonId, preset)
        : getDungeon(config.dungeonId).name ?? config.dungeonId;
  const waveBadge =
    chapterWave && chapterWave.waveTotal > 1
      ? chapterWave.unitTotal > 1
        ? ` · ${chapterWave.unitLabel ?? `第 ${chapterWave.unitIndex + 1} 阵`} · 第 ${
            chapterWave.waveInUnit + 1
          }/3 场${chapterWave.waveLabel ? `「${chapterWave.waveLabel}」` : ''}`
        : ` · 第 ${chapterWave.waveIndex + 1}/${chapterWave.waveTotal} 场${
            chapterWave.waveLabel ? `「${chapterWave.waveLabel}」` : ''
          }`
      : '';

  const teachNeedDeploy =
    config.kind === 'chapter' &&
    !player.regionChallenge &&
    Boolean(player.tutorialFlags?.ch1EliteTicketGranted) &&
    hasOwnedRareCompanion(player) &&
    !hasRareCompanionOnField(player) &&
    chapterWave?.unitIndex === 0 &&
    chapterWave.waveInUnit === 2;
  const teachGateHard =
    config.kind === 'chapter' && !regional?.finale && ch1EliteGateActive(player);
  const staminaHave = getStaminaView(player).current;
  const master = config.challenge && player.twin?.disciple;
  const exposure = master && discipleExposure(player);
  const scavenge = config.kind === 'dungeon' && huntOpening(player,config.dungeonId,config).scavenge;
  const showTwin = config.kind === 'dungeon' && supportsHuntTraits(config.dungeonId, scavenge);
  const normalHunt = showTwin && gear && gear.tier === 'normal';
  const canMirror = Boolean(normalHunt && knowsTwin(player) && config.dungeonId === TWIN.source);
  const mirror = canMirror && altered;
  const field = normalHunt && activeField(player,config.dungeonId);
  const canUseMirrorBait = Boolean(config.kind === 'dungeon' && isGearDungeonId(config.dungeonId) &&
    gear && gear.tier === 'normal' && !scavenge && !mirror && !field && !config.challenge && !config.huntMutation && player.mirrorBait &&
    !player.battleSession);
  const mirrorBait = canUseMirrorBait && baited;
  const canStart = Boolean(preview && partyCount > 0 && !teachNeedDeploy && (scavenge || staminaHave >= staminaCost) &&
    (!mirrorBait || !config.mirrorBait && !player.battleSession));
  const realityPrep = !scavenge && realityView(player).preparation;
  const rankPreview = useMemo(() => {
    if (!preview || !gear || config.kind !== 'dungeon') return null;
    const shown = structuredClone(preview);
    if (showTwin || config.huntMutation) {
      prepareHuntTraits(player, shown, config.dungeonId, mirror,
        config.challenge ? structuredClone(player.twin?.disciple) : undefined, mirrorBait, config.huntMutation);
      if (mirrorBait) prepareEnemyWeaponSpirit(player, shown);
    }
    return shown;
  }, [preview, gear, config, player, mirror, mirrorBait, showTwin]);

  const handleStart = () => {
    if (teachNeedDeploy) {
      pushNotice('蓝卡还在替补席——点席下伙伴上阵后再开。');
      return;
    }
    const fresh = buildPreparedBattle(player, {...config,mirror, mirrorBait}, config.encounterIndex);
    if (fresh) onConfirmStart(fresh, scavenge, mirror, mirrorBait);
  };

  if (!encounter) {
    return <p className="text-sm text-destructive">遭遇数据缺失，请返回。</p>;
  }

  if (gear) {
    const actual = rankPreview?.mixed ?? ENCOUNTERS.find(e => e.id === rankPreview?.encounterId) ?? encounter;
    const pressure = rankPreview && !master ? formationPressure(rankPreview) : undefined;
    const retry = rankPreview && canRehearseHunt(player,rankPreview,config.dungeonId,
      {...config,scavenge,mirror,mirrorBait}) ? rankPreview : null;
    const result = trial?.preview === retry ? trial : undefined;
    const enemies = rankPreview?.enemy.units ?? [];
    const mutation = huntMutation(config.huntMutation);
    const lead = rankPreview && config.huntMutation && mutationTarget(rankPreview, config.huntMutation);
    const medics = enemies.filter(u => !u.shadeOf && u.skill.tags.includes('heal')).map(u => u.slot);
    const medicSlot = player.formation.hero && !medics.includes(player.formation.hero)
      ? medics.find(slot => !Object.values(player.formation).includes(slot)) : undefined;
    const shadows = enemies.filter(u => u.shadeOf && !u.weaponSpiritOf).length;
    const enemySpirits = enemies.filter(u => u.weaponSpiritOf).length;
    return <section className="night-pass night-prep">
      <header className="night-heading">
        <h2>{master ? discipleName(master) : '战前布阵'}</h2>
        <div className="flex items-center gap-2">
          <span>{dungeonLabel} · {master ? '首领挑战' : GEAR_TIER_LABELS[gear.tier]}</span>
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('moyu:boss-key'))}
            aria-label="摸鱼老板键伪装"
            title="摸鱼老板键（快捷键 Alt+B / Option+B）"
            className="btn-subtle px-2 py-0.5 text-[11px] text-stone-300"
          >
            伪装
          </button>
        </div>
      </header>
      <div className="night-scroll">
        {mutation && lead ? <div className="night-pressure" aria-label="异变敌情">
          <b>{lead.slot}号主医 · {mutation.name}</b><span>{mutation.effect}<br />{mutation.counter}</span>
        </div> : <p className="night-clue">{master ? discipleHint(master,mirror) : field ? `${FIELDS[field].name} · ${FIELDS[field].risk}` : rankPreview?.wild
          ? `${WILD[rankPreview.wild.id].enemy} · ${wildTactics[rankPreview.wild.id]}`
          : (retry && tacticalHints[1]) || actual.prepHint || hunt?.plan || encounterDisplayName}</p>}
        {exposure ? <p className="night-party-advice">{exposure.count
          ? `${exposure.name} ${exposure.count} 影暴露，预计轮末反噬 ${exposure.percent}% · 分列可减伤`
          : '当前阵型 · 分身无噬影风险'}</p>
          : !master && shieldHint && !scavenge ? <p className="night-party-advice">{shieldHint}</p>
          : !master && !mutation && buildBrief && !scavenge && !pressure ? <p className="night-party-advice">{buildBrief.advice}</p> : null}
        <div className="night-heading"><h3>{actual.formationName ?? '敌方阵位'}</h3>
          <span>{mirror ? '镜界 · ' : ''}敌方 {enemies.length-shadows-enemySpirits} 人{shadows ? ` + ${shadows} 影卫` : ''}{enemySpirits ? ` + ${enemySpirits} 剑灵` : ''}</span></div>
        <div className="night-enemy" aria-label="敌情预览">
          {[7,8,9,4,5,6,1,2,3].map(n => {
            const unit = enemies.find(u => u.slot === n);
            return unit ? <div key={n} className="night-foe" data-slot={n} data-rule={unit.ruleId} data-pressure={pressure?.sources.includes(unit.slot) || undefined} data-rank={unit.shadeOf ? 'shade' : unit.rank}>
              <b><em>{n}</em><span>{unit.weaponSpiritOf ? unit.name : unit.shadeOf ? '影卫' : unit.name}</span></b>
              <small>{unit.uid === lead?.uid ? '主医 · 溢疗转盾' : unit.weaponSpiritOf ? '剑灵·绑定者施技后补攻' : unit.shadeOf ? '替死' : unit.skill.name} · {unit.shield ? `盾 ${formatStat(unit.shield, { compact: true })}` : `血 ${formatStat(unit.hp, { compact: true })}`}</small>
            </div> : <div key={n}>{n}</div>;
          })}
        </div>
        {pressure && <div className="night-pressure" role="status">
          <b>{pressure.sources.join('、')}号 · {pressure.skill}</b><span>{pressure.text}</span>
        </div>}
        {retry ? <div className="night-rehearse">
          <span role="status" data-won={result?.won}>{result?.text ?? '敌阵保留 · 试阵不耗体力，无掉落'}</span>
          <button type="button" onClick={() => {
            const end = runAutoBattle(retry, player.seed);
            const down = summarizeBattle(end).firstDown;
            const won = end.status === 'won';
            setTrial({ preview: retry, won, text: won ? `试阵胜 · ${end.turn} 回合`
              : `试阵败 · ${down ? `${down.name}第 ${down.turn} 回合先倒` : `坚持 ${end.turn} 回合`}` });
          }}>免费试阵</button>
        </div> : !pressure && <div className="night-cross">◇　交 锋　◇</div>}
        <div className="night-heading"><h3>我方布阵　{partyCount}/{MAX_PARTY_SIZE}</h3><span>点选队友，再点阵位</span></div>
        <FormationEditor player={player} setPlayer={setPlayer} pushNotice={pushNotice} compact showTwin={showTwin} pressureSlots={pressure?.slots} />
        {!scavenge && !mirror && !mirrorBait && !config.challenge && <BagTrialPanel player={player} setPlayer={setPlayer}
          dungeonId={config.dungeonId} encounterIndex={config.encounterIndex} mutation={config.huntMutation} pushNotice={pushNotice} />}
        {showTwin && !mutation && !hasTrait(player) && <p className="night-clue">{normalHunt
          ? '异种随机出没 · 击败有机会领悟特性' : '在山海秘境领悟道韵特性后，可带入本场'}</p>}
        {canUseMirrorBait && <button type="button" className="mirror-switch mirror-bait-switch" aria-pressed={mirrorBait}
          onClick={() => setBaited(on => !on)}>
          <strong>◇ 镜饵</strong><span>敌方携带一具镜铸剑灵<br />胜利另有 {(MIRROR_BAIT_BONUS_DROP_CHANCE * 100).toFixed(0)}% 装备判定</span>
          <b>{mirrorBait ? '已启用' : '启用'}</b>
        </button>}
        {normalHunt && !mirrorBait && <FieldSwitch player={player} setPlayer={setPlayer} id={config.dungeonId}/>}
        {canMirror && <MirrorSwitch active={mirror} onChange={on => {
          setAltered(on);
          setPlayer(current => rememberMirror(current, on));
        }} />}
        {showTwin && <TwinPanel player={player} setPlayer={setPlayer} />}
        {!showTwin && hasTrait(player) && <p>特性暂停 · {scavenge ? '拾遗' : GEAR_TIER_LABELS[gear.tier]}不生效</p>}
        {!mutation && medicSlot && <button className="stage-text-link" type="button" onClick={() => setPlayer(current =>
          !Object.values(current.formation).includes(medicSlot) && current.formation.hero
            ? placeUnit(current, 'hero', medicSlot) : current)}>主角移到 {medicSlot} 号试对位 ›</button>}
        {realityPrep && <p className="night-clue">{realityPrep.kind === 'study' ? '下场胜利集中经验给指定伙伴，其余队员经验为 0。'
          : `下场胜利 · 随机槽位池含${SLOT_NAMES[realityPrep.slot]}，不保证掉落。`}</p>}
        <details className="night-strategy">
          <summary>技能与阵容方案　{[...modifierNames, ...resonanceNames].join(' · ')}</summary>
          <TeamPresetBar player={player} setPlayer={setPlayer} pushNotice={pushNotice} />
          {tacticalHints.map(hint => <p key={hint}>{hint}</p>)}
          <section aria-label="当前队伍手段">{preview?.player.units.map(unit => <p key={unit.uid}>{unit.name}　{unitCombatTools(unit)
            .map(tool => tool.label + (tool.source === 'gear' ? '·装' : '')).join(' / ')}</p>)}</section>
          {enemies.filter(u => !u.shadeOf).map(unit => <p key={unit.uid}>{unit.slot}号 {unit.name} · {unit.skill.name}　生命 {formatStat(unit.hp)}　护盾 {formatStat(unit.shield)}</p>)}
        </details>
        {scavenge && <ScavengeInfo player={player} />}
      </div>
      <footer className="night-actions">
        <button type="button" onClick={onBack}>返回</button>
        <button type="button" className="night-primary" disabled={!canStart} onClick={handleStart}>
          {!partyCount ? '请先上阵至少一人' : scavenge ? '开始拾遗 · 0体力' :
            staminaHave < staminaCost ? `体力不足（${staminaHave}/${staminaCost}）` : `${master ? '挑战首领' : '开始战斗'} · 体力 ${staminaCost}`}
        </button>
      </footer>
    </section>;
  }

  return (
    <div className="battle-prep-screen flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden">
      <div className="flex shrink-0 items-center justify-between gap-2 pb-1.5">
        <button
          type="button"
          onClick={onBack}
          className="font-mono text-[11px] text-muted-foreground hover:text-foreground"
        >
          ← 返回
        </button>
        <div className="flex items-center gap-2">
          <span className="font-mono text-[10px] text-muted-foreground">
            {dungeonLabel}
            {waveBadge}
          </span>
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('moyu:boss-key'))}
            aria-label="摸鱼老板键伪装"
            title="摸鱼老板键（快捷键 Alt+B / Option+B）"
            className="btn-subtle px-2 py-0.5 text-[11px] text-stone-300"
          >
            伪装
          </button>
        </div>
      </div>

      <div className="battle-prep-scroll pb-6">
        <div className="battle-prep-intel">
          {realityPrep ? <p className="reality-prepared">
            {realityPrep.kind === 'study'
              ? '现实准备：下场胜利集中经验给指定伙伴，其他伙伴本场经验为0，总经验不变。'
              : `装备目标：${SLOT_NAMES[realityPrep.slot]}，${config.kind === 'dungeon'
                ? '随机槽位池包含目标，不保证掉落。' : '仅下次秘境胜利执行，本场不会消耗整理安排。'}`}
          </p> : null}
          <BattlePrepBrief
            encounterId={encounter.id}
            encounterName={tower ? `第${tower.floor}层 · ${tower.title}` : encounterDisplayName}
            modifierLabels={modifierNames}
            rules={regionalDetails?.rules}
            resonanceLabels={resonanceNames}
            prepHint={shieldHint ?? tower?.hint ?? encounter.prepHint}
          />
          {preview ? <section className="battle-combat-tools" aria-label="当前队伍手段">
            <header>当前技能／装备摘要 <span>实战按触发条件自动生效</span></header>
            <div>{preview.player.units.map(unit => <p key={unit.uid}><strong>{unit.name}</strong>
              {unitCombatTools(unit).map(tool => <span key={tool.label} className={tool.source === 'gear' ? 'gear' : ''}
                title={tool.source === 'gear' ? '来自装备特技' : '来自当前技能'}>
                {tool.label}{tool.source === 'gear' ? '·装' : ''}
              </span>)}
            </p>)}</div>
          </section> : null}
          {entryAdvice?.row ? <DangerEntryBrief advice={entryAdvice} /> : tacticalHints.length ? (
            <aside className="battle-formation-hints" aria-label="站位提示">
              <strong>站位提示</strong>
              {tacticalHints.map(hint => <p key={hint}>{hint}</p>)}
            </aside>
          ) : null}

          {teachGateHard ? (
            <p className="rounded-lg border border-rose-400/40 bg-rose-100/30 px-3 py-2 font-mono text-[11px] leading-relaxed text-rose-800/90">
              本场精锐护甲较高，建议检查破甲、灵伤与队伍搭配。敌人强度不会随寻访结果改变。
            </p>
          ) : null}
          {teachNeedDeploy ? (
            <p className="rounded-lg border border-amber-400/40 bg-amber-100/30 px-3 py-2 font-mono text-[11px] leading-relaxed text-amber-800/90">
              蓝卡已入手但未上阵——点下方席位把良品拖进九宫，再开战。
            </p>
          ) : null}

        </div>
        <div className="battle-prep-formations">
        <section className="battle-prep-allies flex min-h-0 flex-col">
          <TeamPresetBar player={player} setPlayer={setPlayer} pushNotice={pushNotice} />
          <p className="mb-1 shrink-0 font-mono text-[9px] tracking-[0.14em] text-teal-800/80">
            我方布阵 · {partyCount}/{MAX_PARTY_SIZE}
          </p>
          <FormationEditor
            showTwin={showTwin}
            player={player}
            setPlayer={setPlayer}
            pushNotice={pushNotice}
            compact
          />
        </section>
          {preview ? (
            <section>
              <p className="mb-1 font-mono text-[9px] tracking-[0.14em] text-rose-800/75">
                敌情预览
                {config.kind === 'chapter' && chapterWave ? (
                  <span className="ml-1.5 font-normal text-muted-foreground">
                    ·{' '}
                    {chapterWave.waveInUnit < 2
                      ? '区域遭遇'
                      : encounterDisplayTier(encounter.id) === 'boss'
                        ? '首领'
                        : encounterDisplayTier(encounter.id) === 'elite'
                          ? '精锐'
                          : '区域遭遇'}
                    {chapterWave.waveLabel ? `（${chapterWave.waveLabel}）` : ''}
                  </span>
                ) : null}
              </p>
              <BattleGridEnemyOnly battle={preview} />
            </section>
          ) : null}
        </div>
      </div>

      <div className="relative shrink-0 border-t border-border/60 bg-background/95 px-3 pt-2 pb-[max(0.25rem,env(safe-area-inset-bottom))] before:pointer-events-none before:absolute before:inset-x-0 before:-top-6 before:h-6 before:bg-gradient-to-t before:from-[#081318] before:to-transparent">
        <div className="mx-auto w-full max-w-3xl">
        {scavenge && <ScavengeInfo player={player} />}
        <button
          type="button"
          disabled={!canStart}
          onClick={handleStart}
          className={cn(
            'min-h-11 w-full rounded-md px-4 py-2.5 text-center text-sm font-medium',
            canStart
              ? 'bg-primary text-primary-foreground shadow-primary/25 hover:brightness-110'
              : 'cursor-not-allowed bg-muted text-muted-foreground',
          )}
        >
          {partyCount === 0
            ? '请先上阵至少一人'
            : teachNeedDeploy
              ? '请先把蓝卡上阵'
              : scavenge ? '开始拾遗 · 0体力'
              : staminaHave < staminaCost
                ? `体力不足（${staminaHave}/${staminaCost}）`
              : staminaCost > 0
                ? `开始战斗 · 体力 ${staminaCost}`
                : '开始战斗'}
        </button>
        </div>
      </div>
    </div>
  );
}
