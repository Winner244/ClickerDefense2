import * as React from 'react';
import { connect } from 'react-redux';

import { Game } from '../../../gameApp/gameSystems/Game';
import { Sandbox, SandboxInfo, SandboxPalette, sandboxHeroType } from '../../../gameApp/gameSystems/Sandbox';
import { HERO_TYPES } from '../../../gameApp/units/heroes/HeroTypes';
import { DayNight, DayPhase } from '../../../gameApp/gameSystems/DayNight';
import { Lighting } from '../../../gameApp/gameSystems/Lighting';
import { Buildings } from '../../../gameApp/buildings/Buildings';
import { Menu } from '../../components/Menu/Menu';

import { ApplicationState } from '../../store';
import * as SettingsStore from '../../store/SettingsStore';

import './SandboxPage.scss';

type Props = SettingsStore.SettingsState;

type State = {
    info: SandboxInfo | null;
    revision: number;
};

const PALETTE: SandboxPalette[] = ['deer', 'hare', 'wolf', 'smokespider', 'villager', ...HERO_TYPES.map(t => `hero_${t}` as SandboxPalette)];

/** Фазы суток по порядку: день, закат, ночь, рассвет */
const PHASES: DayPhase[] = ['day', 'dusk', 'night', 'dawn'];

/** Направления взгляда: [dx, dy, стрелка] по сетке 3×3 (центр пустой) */
const DIRECTIONS: ([number, number, string] | null)[] = [
    [-1, -1, '↖'], [0, -1, '↑'], [1, -1, '↗'],
    [-1, 0, '←'], null, [1, 0, '→'],
    [-1, 1, '↙'], [0, 1, '↓'], [1, 1, '↘'],
];

/** Песочница: проверка анимаций и скриптов существ на общей сохранённой карте (состояние хранится отдельно от игры) */
export class SandboxPage extends React.Component<Props, State> {
    private unsubscribe?: () => void;
    private timer?: number;

    constructor(props: Props) {
        super(props);
        this.state = { info: null, revision: 0 };
    }

    componentDidMount(): void {
        Sandbox.enter();
        Menu.hide();
        Game.continue();
        this.unsubscribe = Sandbox.subscribe(() => this.refresh());
        this.timer = window.setInterval(() => this.refresh(), 150);
    }

    componentWillUnmount(): void {
        this.unsubscribe?.();
        window.clearInterval(this.timer);
        Sandbox.isUiHovered = false;
        Sandbox.exit();
        Game.reloadState(); //вернуть игру из сохранения
    }

    private refresh(): void {
        this.setState({ info: Sandbox.getInfo(), revision: this.state.revision + 1 });
    }

    private kindLabel(kind: SandboxPalette): string {
        const lang = this.props.language.Sandbox;
        const heroType = sandboxHeroType(kind);
        if (heroType) {
            return this.props.language.Heroes.Names[heroType];
        }
        switch (kind) {
            case 'deer': return lang.DeerLabel;
            case 'hare': return lang.HareLabel;
            case 'smokespider': return lang.SmokeSpiderLabel;
            case 'wolf': return lang.WolfLabel;
            default: return lang.VillagerLabel;
        }
    }

    private renderPalette(): React.ReactNode {
        const lang = this.props.language.Sandbox;
        return <div className='sandbox__section'>
            <div className='sandbox__sectionTitle'>{lang.SectionPlaceLabel}</div>
            <div className='sandbox__items'>
                {PALETTE.map(kind => {
                    const isSelected = Sandbox.palette === kind;
                    const label = this.kindLabel(kind);
                    return <button
                        key={kind}
                        className={'sandbox__itemButton' + (isSelected ? ' sandbox__itemButton--selected' : '')}
                        onClick={() => Sandbox.setPalette(kind)}
                        aria-pressed={isSelected}
                        title={label}
                    >
                        <img src={Sandbox.ICONS[kind]} alt={label} />
                        <span className='sandbox__itemLabel'>{label}</span>
                    </button>;
                })}
            </div>
        </div>;
    }

    private renderBuildings(): React.ReactNode {
        const lang = this.props.language.Sandbox;
        return <div className='sandbox__section'>
            <div className='sandbox__sectionTitle'>{lang.SectionBuildingsLabel}</div>
            <div className='sandbox__items'>
                {Buildings.buildable.map(type => {
                    const isSelected = Buildings.placing === type;
                    const label = this.props.language.ActionsPanel.Buildings[type.key] ?? type.key;
                    return <button
                        key={type.key}
                        className={'sandbox__itemButton' + (isSelected ? ' sandbox__itemButton--selected' : '')}
                        onClick={() => Sandbox.setBuilding(type)}
                        aria-pressed={isSelected}
                        title={label}
                    >
                        <img src={type.imageUrl} alt={label} />
                        <span className='sandbox__itemLabel'>{label}</span>
                    </button>;
                })}
            </div>
            <div className='sandbox__row sandbox__row--top'>
                <button className='sandbox__button sandbox__button--danger' onClick={() => Sandbox.clearBuildings()}>{lang.ClearBuildingsLabel}</button>
            </div>
        </div>;
    }

    private phaseLabel(phase: DayPhase): string {
        const lang = this.props.language.Sandbox;
        switch (phase) {
            case 'day': return lang.PhaseDayLabel;
            case 'dusk': return lang.PhaseDuskLabel;
            case 'night': return lang.PhaseNightLabel;
            default: return lang.PhaseDawnLabel;
        }
    }

    private renderDayPhase(): React.ReactNode {
        const lang = this.props.language.Sandbox;
        return <div className='sandbox__section'>
            <div className='sandbox__sectionTitle'>{lang.SectionDayPhaseLabel}</div>
            <div className='sandbox__row'>
                {PHASES.map(phase => <button
                    key={phase}
                    className={'sandbox__button' + (DayNight.phase === phase ? ' sandbox__button--selected' : '')}
                    onClick={() => Sandbox.setDayPhase(phase)}
                >{this.phaseLabel(phase)}</button>)}
            </div>
            <input
                className='sandbox__slider'
                type='range'
                min={0}
                max={Lighting.cycleLengthMs - 1}
                step={1000}
                value={Math.round(Lighting.currentMs)}
                onChange={e => Sandbox.setDayTime(Number(e.target.value))}
                title={lang.TimeSliderLabel}
                aria-label={lang.TimeSliderLabel}
            />
            <div className='sandbox__timeRow'>
                <label className='sandbox__check'>
                    <input type='checkbox' checked={Lighting.isSandboxTimeRunning} onChange={e => Sandbox.setDayTimeRunning(e.target.checked)} />
                    {lang.TimeRunningLabel}
                </label>
                {Lighting.isSandboxTimeRunning ? <>
                    <input
                        className='sandbox__speedSlider'
                        type='range'
                        min={1}
                        max={Lighting.SANDBOX_MAX_SPEED}
                        step={1}
                        value={Lighting.sandboxSpeed}
                        onChange={e => Sandbox.setDayTimeSpeed(Number(e.target.value))}
                        title={lang.TimeSpeedLabel}
                        aria-label={lang.TimeSpeedLabel}
                    />
                    <span className='sandbox__speedValue'>{Lighting.sandboxSpeed}x</span>
                </> : null}
            </div>
            <label className='sandbox__check'>
                <input type='checkbox' checked={Sandbox.isLiveNight} onChange={e => Sandbox.setLiveNight(e.target.checked)} />
                {lang.LiveNightLabel}
            </label>
        </div>;
    }

    private renderMode(): React.ReactNode {
        const lang = this.props.language.Sandbox;
        return <div className='sandbox__section'>
            <div className='sandbox__sectionTitle'>{lang.SectionToolLabel}</div>
            <div className='sandbox__row'>
                <button
                    className={'sandbox__button' + (Sandbox.tool === 'control' ? ' sandbox__button--selected' : '')}
                    onClick={() => Sandbox.setTool('control')}
                    title={lang.ToolControlHint}
                >{lang.ToolControlLabel}</button>
                <button
                    className={'sandbox__button' + (Sandbox.tool === 'player' ? ' sandbox__button--selected' : '')}
                    onClick={() => Sandbox.setTool('player')}
                    title={lang.ToolPlayerHint}
                >{lang.ToolPlayerLabel}</button>
            </div>
            <label className='sandbox__check'>
                <input type='checkbox' checked={Sandbox.isRun} onChange={e => Sandbox.setRun(e.target.checked)} />
                {lang.RunLabel}
            </label>
        </div>;
    }

    private renderSelected(): React.ReactNode {
        const lang = this.props.language.Sandbox;
        const info = this.state.info;
        const building = Sandbox.selectedBuilding;
        if (!info && building) {
            const key = (building.type.baseType ?? building.type).key; //повёрнутый вариант — название основного типа
            const name = this.props.language.ActionsPanel.Buildings[key] ?? key;
            return <div className='sandbox__section'>
                <div className='sandbox__label'>{name}</div>
                <div className='sandbox__row'>
                    <button className='sandbox__button sandbox__button--danger' onClick={() => Sandbox.removeSelected()}>{lang.RemoveLabel}</button>
                </div>
            </div>;
        }
        if (!info) {
            return null;
        }
        const isVillager = info.kind === 'villager' || !!sandboxHeroType(info.kind);
        const isAlive = !info.isDowned;
        return <div className='sandbox__section'>
            {isAlive ? <>
                {!isVillager ? <label className='sandbox__check'>
                    <input type='checkbox' checked={!info.isManual} onChange={e => Sandbox.setManual(!e.target.checked)} />
                    {lang.AiLabel}
                </label> : null}
                <div className='sandbox__label'>{lang.PosesLabel}</div>
                <div className='sandbox__row'>
                    {info.poses.map(pose => <button
                        key={pose}
                        className={'sandbox__button' + (info.isManual && info.pose === pose ? ' sandbox__button--selected' : '')}
                        onClick={() => Sandbox.setPose(pose)}
                    >{lang.PoseLabels[pose] ?? pose}</button>)}
                </div>
            </> : null}

            {isAlive ? <>
                <div className='sandbox__label'>{lang.DirectionLabel}</div>
                <div className='sandbox__directions'>
                    {DIRECTIONS.map((d, i) => d
                        ? <button
                            key={i}
                            className='sandbox__dirButton'
                            onClick={() => Sandbox.setFacing(d[0], d[1])}
                            title={lang.DirectionLabels[i]}
                            aria-label={lang.DirectionLabels[i]}
                        >{d[2]}</button>
                        : <span key={i}></span>)}
                </div>
            </> : null}

            <div className='sandbox__label'>{lang.ActionsLabel}</div>
            <div className='sandbox__row'>
                {!isVillager ? <button className='sandbox__button' onClick={() => Sandbox.hitArrow()} disabled={!isAlive}>{lang.ArrowHitLabel}</button> : null}
                <button className='sandbox__button' onClick={() => Sandbox.hitMelee()} disabled={!isAlive}>{lang.MeleeHitLabel}</button>
                <button className='sandbox__button sandbox__button--heal' onClick={() => Sandbox.heal()} disabled={!isAlive && isVillager}>{lang.HealLabel}</button>
                <button className='sandbox__button sandbox__button--kill' onClick={() => Sandbox.kill()} disabled={!isAlive}>{lang.KillLabel}</button>
                {info.kind === 'wolf' ? <button className='sandbox__button' onClick={() => Sandbox.tame()} disabled={!isAlive || info.isTamed}>{lang.TameLabel}</button> : null}
                {isVillager ? <button className='sandbox__button' onClick={() => Sandbox.stopVillager()}>{lang.StopLabel}</button> : null}
                <button className='sandbox__button sandbox__button--danger' onClick={() => Sandbox.removeSelected()}>{lang.RemoveLabel}</button>
            </div>
        </div>;
    }

    render(): React.ReactNode {
        const lang = this.props.language.Sandbox;
        return <div className='sandbox'>
            <div
                className='sandbox__panel'
                onMouseEnter={() => Sandbox.isUiHovered = true}
                onMouseLeave={() => Sandbox.isUiHovered = false}
            >
                <div className='sandbox__title'>{lang.HeaderLabel}</div>
                <div className='sandbox__subtitle'>{lang.SubtitleLabel}</div>

                {this.renderDayPhase()}
                {this.renderPalette()}
                {this.renderBuildings()}
                {this.renderSelected()}
                {this.renderMode()}

                <div className='sandbox__section'>
                    <button className='sandbox__button sandbox__button--danger' onClick={() => Sandbox.resetSaved()}>{lang.ResetSandboxLabel}</button>
                </div>
            </div>
        </div>;
    }
}

export default connect((state: ApplicationState) => {
    return {
        ...(state.settings as SettingsStore.SettingsState),
    };
})(SandboxPage);
