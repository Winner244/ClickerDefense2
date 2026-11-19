import * as React from 'react';
import { connect } from 'react-redux';

import { Game } from '../../../gameApp/gameSystems/Game';
import { Sandbox, SandboxInfo, SandboxPalette } from '../../../gameApp/gameSystems/Sandbox';
import { Menu } from '../../components/Menu/Menu';

import { ApplicationState } from '../../store';
import * as SettingsStore from '../../store/SettingsStore';

import './SandboxPage.scss';

type Props = SettingsStore.SettingsState;

type State = {
    info: SandboxInfo | null;
    revision: number;
};

const PALETTE: SandboxPalette[] = ['deer', 'hare', 'wolf', 'villager'];

/** Направления взгляда: [dx, dy, стрелка] по сетке 3×3 (центр пустой) */
const DIRECTIONS: ([number, number, string] | null)[] = [
    [-1, -1, '↖'], [0, -1, '↑'], [1, -1, '↗'],
    [-1, 0, '←'], null, [1, 0, '→'],
    [-1, 1, '↙'], [0, 1, '↓'], [1, 1, '↘'],
];

/** Песочница: проверка анимаций и скриптов существ на общей сохранённой карте (ничего не сохраняется) */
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
        switch (kind) {
            case 'deer': return lang.DeerLabel;
            case 'hare': return lang.HareLabel;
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

    private renderModeAndTime(): React.ReactNode {
        const lang = this.props.language.Sandbox;
        return <>
            <div className='sandbox__section'>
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
            </div>

            <div className='sandbox__section'>
                <div className='sandbox__sectionTitle'>{lang.SectionTimeLabel}</div>
                <div className='sandbox__slider'>
                    {lang.SpeedLabel}: <b>×{Sandbox.timeScale.toFixed(2)}</b>
                    <input
                        type='range'
                        min={0.05}
                        max={2}
                        step={0.05}
                        value={Sandbox.timeScale}
                        onChange={e => Sandbox.setTimeScale(Number(e.target.value))}
                    />
                </div>
                <div className='sandbox__row'>
                    <button className='sandbox__button' onClick={() => Sandbox.toggleTimePause()}>
                        {Sandbox.isTimePaused ? lang.ResumeLabel : lang.PauseLabel}
                    </button>
                    <button className='sandbox__button' onClick={() => Sandbox.stepFrame()} disabled={!Sandbox.isTimePaused}>
                        {lang.StepLabel}
                    </button>
                    <button className='sandbox__button' onClick={() => Sandbox.setTimeScale(1)}>×1</button>
                </div>
            </div>
        </>;
    }

    private renderSelected(): React.ReactNode {
        const lang = this.props.language.Sandbox;
        const info = this.state.info;
        if (!info) {
            return <div className='sandbox__section'>
                <div className='sandbox__sectionTitle'>{lang.SectionSelectedLabel}</div>
                <div className='sandbox__info'>{lang.NothingSelectedLabel}</div>
            </div>;
        }
        const isVillager = info.kind === 'villager';
        const isAlive = !info.isDowned;
        return <div className='sandbox__section'>
            <div className='sandbox__sectionTitle'>{lang.SectionSelectedLabel}: {this.kindLabel(info.kind)}</div>
            <div className='sandbox__info'>
                <div>{lang.HealthLabel}: {info.health.toFixed(1)} / {info.healthMax}{info.isDowned ? ' (' + (isVillager ? lang.DeadLabel : lang.DownedLabel) + ')' : ''}</div>
                <div>{lang.StageLabel}: {info.isManual ? lang.ManualStageLabel : info.stage}</div>
                <div>{lang.PositionLabel}: {Math.round(info.x)}, {Math.round(info.y)}</div>
                {info.isTamed ? <div>{lang.TamedLabel}</div> : null}
            </div>

            {!isVillager && isAlive ? <>
                <label className='sandbox__check'>
                    <input type='checkbox' checked={!info.isManual} onChange={e => Sandbox.setManual(!e.target.checked)} />
                    {lang.AiLabel}
                </label>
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
                <button className='sandbox__button' onClick={() => Sandbox.heal()} disabled={!isAlive}>{lang.HealLabel}</button>
                <button className='sandbox__button' onClick={() => Sandbox.kill()} disabled={!isAlive}>{lang.KillLabel}</button>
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

                {this.renderPalette()}
                {this.renderSelected()}
                {this.renderModeAndTime()}

                <div className='sandbox__section'>
                    <div className='sandbox__sectionTitle'>{lang.SectionWorldLabel}</div>
                    <div className='sandbox__row'>
                        <button className='sandbox__button' onClick={() => Sandbox.reloadMap()}>{lang.ReloadMapLabel}</button>
                        <button className='sandbox__button sandbox__button--danger' onClick={() => Sandbox.clearCreatures()}>{lang.ClearCreaturesLabel}</button>
                    </div>
                </div>

                <div className='sandbox__section'>
                    <div className='sandbox__sectionTitle'>{lang.SectionHintsLabel}</div>
                    <div className='sandbox__hint'>
                        {lang.HintLines.map((line, i) => <div key={i}>{line}</div>)}
                    </div>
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
