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
    isVisible: boolean;
};

/**
 * Показатель дня и ночи сверху по центру: днём солнце, ночью луна, без фона.
 * Сверху на светило постепенно опускается затемнение: к концу дня солнце тёмное целиком и сменяется луной,
 * луна так же темнеет к концу ночи (после рассвета) и сменяется солнцем.
 * Подсказка — сколько осталось до ночи/утра.
 */
class DayNightIndicator extends React.Component<Props, State> {
    state: State = { cycleMs: DayNight.cycleMs, isVisible: this.getIsVisible() };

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
        const isVisible = this.getIsVisible();
        if (cycleMs !== this.state.cycleMs || isVisible !== this.state.isVisible) {
            this.setState({ cycleMs, isVisible });
        }
    };

    private static formatTime(ms: number): string {
        const total = Math.max(0, Math.ceil(ms / 1000));
        const m = Math.floor(total / 60);
        const sec = total % 60;
        return `${m}:${sec < 10 ? '0' : ''}${sec}`;
    }

    /** Сколько прошло текущего светила 0..1: днём — доля дня, ночью — доля ночи (от заката до конца рассвета) */
    private static progress(cycleMs: number, isDay: boolean): number {
        const p = isDay ? cycleMs / DayNight.dayMs : (cycleMs - DayNight.dayMs) / DayNight.nightMs;
        return Math.max(0, Math.min(1, p));
    }

    render() {
        if (!this.state.isVisible) {
            return null;
        }
        const { cycleMs } = this.state;
        const dayMs = DayNight.dayMs;
        const isCycle = DayNight.isCycle;
        const isDay = !isCycle || cycleMs < dayMs;
        const progress = isCycle ? DayNightIndicator.progress(cycleMs, isDay) : 0;

        const lang = this.props.language.TopHeader;
        const title = !isCycle ? undefined : isDay
            ? lang.TimeToNight.replace('{0}', DayNightIndicator.formatTime(dayMs - cycleMs))
            : lang.TimeToMorning.replace('{0}', DayNightIndicator.formatTime(dayMs + DayNight.nightMs - cycleMs));

        // сверху опускается затемнение: к концу дня солнце тёмное целиком, к концу ночи — луна.
        // Неактивное светило держит своё затемнение (солнце тёмное, луна светлая), чтобы при смене оно не «отматывалось» на глазах
        const sunDark = isDay ? progress : 1;
        const moonDark = isDay ? 0 : progress;
        const shade = (dark: number): React.CSSProperties => ({ height: `${(dark * 100).toFixed(2)}%` });

        return (
            <div className={clsx(s.dayNight, 'noselect')} title={title}>
                <div className={clsx(s.dayNight__body, !isDay && s.dayNight__body_hidden)}>
                    <img className={clsx(s.dayNight__img, 'nodrag')} src={sunImg} alt="" />
                    <div className={s.dayNight__shade} style={shade(sunDark)}>
                        <img className={clsx(s.dayNight__img, s.dayNight__img_dark, 'nodrag')} src={sunImg} alt="" />
                    </div>
                </div>
                <div className={clsx(s.dayNight__body, s.dayNight__body_moon, isDay && s.dayNight__body_hidden)}>
                    <img className={clsx(s.dayNight__img, 'nodrag')} src={moonImg} alt="" />
                    <div className={s.dayNight__shade} style={shade(moonDark)}>
                        <img className={clsx(s.dayNight__img, s.dayNight__img_dark, 'nodrag')} src={moonImg} alt="" />
                    </div>
                </div>
            </div>
        );
    }
}

export default connect(
    (state: ApplicationState) => ({ ...state.settings }),
    SettingsStore.actionCreators
)(DayNightIndicator);
