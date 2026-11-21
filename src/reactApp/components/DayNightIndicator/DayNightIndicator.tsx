import * as React from 'react';
import { connect } from 'react-redux';
import clsx from 'clsx';

import { ApplicationState } from '../../store';
import * as SettingsStore from '../../store/SettingsStore';

import { DayNight } from '../../../gameApp/gameSystems/DayNight';
import { Lighting } from '../../../gameApp/gameSystems/Lighting';
import { Sandbox } from '../../../gameApp/gameSystems/Sandbox';

import sunImg from '../../../assets/img/ui/sun.png';
import moonImg from '../../../assets/img/ui/moon.png';

import s from './DayNightIndicator.module.scss';

type Props = SettingsStore.SettingsState & {
    /** Верхней панели нет (песочница): показывать только пока в песочнице идёт время */
    isStandalone?: boolean;
};

type State = {
    cycleMs: number;
    nightness: number;
    isVisible: boolean;
};

/**
 * Показатель дня и ночи сверху по центру: днём солнце, ночью луна, без фона.
 * Солнце перетекает в луну ровно во время заката (пока не наступит полная ночь), луна обратно в солнце — ровно во время рассвета.
 * Подсказка — сколько осталось до ночи/утра.
 */
class DayNightIndicator extends React.Component<Props, State> {
    state: State = { cycleMs: DayNight.cycleMs, nightness: DayNight.nightness, isVisible: this.getIsVisible() };

    private timer: number = 0;

    componentDidMount() {
        this.timer = window.setInterval(this.tick, 200);
    }

    componentWillUnmount() {
        window.clearInterval(this.timer);
    }

    private getIsVisible(): boolean {
        return !this.props.isStandalone || (Sandbox.isActive && Lighting.isSandboxTimeRunning);
    }

    private tick = () => {
        const cycleMs = Math.round(DayNight.cycleMs / 200) * 200;
        const nightness = Math.round(DayNight.nightness * 100) / 100;
        const isVisible = this.getIsVisible();
        if (cycleMs !== this.state.cycleMs || nightness !== this.state.nightness || isVisible !== this.state.isVisible) {
            this.setState({ cycleMs, nightness, isVisible });
        }
    };

    private static formatTime(ms: number): string {
        const total = Math.max(0, Math.ceil(ms / 1000));
        const m = Math.floor(total / 60);
        const sec = total % 60;
        return `${m}:${sec < 10 ? '0' : ''}${sec}`;
    }

    /** Доля луны 0..1: совпадает с затемнением (растёт весь закат, падает весь рассвет) */
    private get moonShare(): number {
        return this.state.nightness;
    }

    render() {
        if (!this.state.isVisible) {
            return null;
        }
        const { cycleMs } = this.state;
        const dayMs = DayNight.dayMs;
        const moon = this.moonShare;

        const lang = this.props.language.TopHeader;
        const title = !DayNight.isCycle ? undefined : cycleMs < dayMs
            ? lang.TimeToNight.replace('{0}', DayNightIndicator.formatTime(dayMs - cycleMs))
            : lang.TimeToMorning.replace('{0}', DayNightIndicator.formatTime(dayMs + DayNight.nightMs - cycleMs));

        // садясь, солнце краснеет и чуть уменьшается; луна проявляется, поворачиваясь на место
        const sunStyle: React.CSSProperties = {
            opacity: 1 - moon,
            transform: `scale(${(1 - moon * 0.25).toFixed(3)})`,
            filter: `drop-shadow(0 0 5px rgba(255, 150, 20, 0.9)) hue-rotate(${(-25 * moon).toFixed(1)}deg) saturate(${(1 + 0.4 * moon).toFixed(2)}) drop-shadow(0 1px 2px rgba(0, 0, 0, 0.7))`,
        };
        const moonStyle: React.CSSProperties = {
            opacity: moon,
            transform: `rotate(${(-40 * (1 - moon)).toFixed(1)}deg) scale(${(0.75 + moon * 0.25).toFixed(3)})`,
            filter: 'drop-shadow(0 0 4px rgba(170, 200, 255, 0.85)) drop-shadow(0 1px 2px rgba(0, 0, 0, 0.5))',
        };

        return (
            <div className={clsx(s.dayNight, 'noselect')} title={title}>
                <img className={clsx(s.dayNight__body, 'nodrag')} src={sunImg} alt="" style={sunStyle} />
                <img className={clsx(s.dayNight__body, 'nodrag')} src={moonImg} alt="" style={moonStyle} />
            </div>
        );
    }
}

export default connect(
    (state: ApplicationState) => ({ ...state.settings }),
    SettingsStore.actionCreators
)(DayNightIndicator);
