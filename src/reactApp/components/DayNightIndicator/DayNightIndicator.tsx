import * as React from 'react';
import { connect } from 'react-redux';
import clsx from 'clsx';

import { ApplicationState } from '../../store';
import * as SettingsStore from '../../store/SettingsStore';

import { DayNight } from '../../../gameApp/gameSystems/DayNight';
import { DayNightSettings } from '../../../gameApp/gameSystems/DayNightSettings';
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
 * Сколько видимой площади картинки (по непрозрачности) лежит выше каждой строки: profile[y] — доля 0..1 над строкой y.
 * Нужно, чтобы затемнение закрывало ровно свою долю светила: прозрачные поля и тонкие лучи снизу не дают «тёмного хвоста».
 */
const areaProfiles: { [src: string]: number[] } = {};

function loadAreaProfile(src: string, onReady: () => void): void {
    if (areaProfiles[src]) {
        return;
    }
    const img = new Image();
    img.onload = () => {
        const w = img.naturalWidth;
        const h = img.naturalHeight;
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx || !w || !h) {
            return;
        }
        ctx.drawImage(img, 0, 0);
        const data = ctx.getImageData(0, 0, w, h).data;
        const profile = [0];
        let sum = 0;
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                sum += data[(y * w + x) * 4 + 3];
            }
            profile.push(sum);
        }
        areaProfiles[src] = profile.map(v => sum > 0 ? v / sum : 0);
        onReady();
    };
    img.src = src;
}

/** Высота затемнения в % от картинки, чтобы закрыть долю dark её видимой площади */
function shadeHeightPercent(src: string, dark: number): number {
    const profile = areaProfiles[src];
    if (!profile || dark <= 0 || dark >= 1) {
        return Math.max(0, Math.min(1, dark)) * 100;
    }
    const rows = profile.length - 1;
    let y = 0;
    while (y < rows && profile[y + 1] < dark) {
        y++;
    }
    const rowShare = profile[y + 1] - profile[y];
    const inRow = rowShare > 0 ? (dark - profile[y]) / rowShare : 0;
    return (y + inRow) / rows * 100;
}

/**
 * Показатель дня и ночи сверху по центру: днём солнце, ночью луна, без фона.
 * Солнце перетекает в луну ровно во время заката (пока не наступит полная ночь), луна обратно в солнце — ровно во время рассвета.
 * Сверху на светило постепенно опускается затемнение: солнце темнеет весь день и к закату тёмное целиком,
 * луна темнеет всю полную ночь и к рассвету тёмная целиком.
 * Подсказка — сколько осталось до ночи/утра.
 */
class DayNightIndicator extends React.Component<Props, State> {
    state: State = { cycleMs: DayNight.cycleMs, nightness: DayNight.nightness, isVisible: this.getIsVisible() };

    private timer: number = 0;

    componentDidMount() {
        this.timer = window.setInterval(this.tick, 200);
        const redraw = () => this.forceUpdate();
        loadAreaProfile(sunImg, redraw);
        loadAreaProfile(moonImg, redraw);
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

    private static clamp01(v: number): number {
        return Math.max(0, Math.min(1, v));
    }

    /**
     * Затемнение солнца и луны 0..1. Солнце: весь день 0→1, на закате тёмное, на рассвете (появляется) светлое.
     * Луна: на закате (появляется) светлая, всю полную ночь 0→1, на рассвете тёмная.
     */
    private static darkness(cycleMs: number): { sun: number; moon: number } {
        const dayMs = DayNight.dayMs;
        if (cycleMs < dayMs) {
            return { sun: DayNightIndicator.clamp01(cycleMs / dayMs), moon: 0 };
        }
        const t = cycleMs - dayMs;
        const isDawn = t >= DayNight.nightMs - DayNightSettings.DAWN_MS;
        return {
            sun: isDawn ? 0 : 1,
            moon: DayNightIndicator.clamp01((t - DayNightSettings.DUSK_MS) / Math.max(1, DayNightSettings.NIGHT_MS)),
        };
    }

    render() {
        if (!this.state.isVisible) {
            return null;
        }
        const { cycleMs } = this.state;
        const dayMs = DayNight.dayMs;
        const isCycle = DayNight.isCycle;
        const moon = this.state.nightness;
        const dark = isCycle ? DayNightIndicator.darkness(cycleMs) : { sun: 0, moon: 0 };

        const lang = this.props.language.TopHeader;
        const title = !isCycle ? undefined : cycleMs < dayMs
            ? lang.TimeToNight.replace('{0}', DayNightIndicator.formatTime(dayMs - cycleMs))
            : lang.TimeToMorning.replace('{0}', DayNightIndicator.formatTime(dayMs + DayNight.nightMs - cycleMs));

        // садясь, солнце краснеет и чуть уменьшается; луна проявляется, поворачиваясь на место
        const sunStyle: React.CSSProperties = {
            opacity: 1 - moon,
            transform: `scale(${(1 - moon * 0.25).toFixed(3)})`,
            filter: `hue-rotate(${(-25 * moon).toFixed(1)}deg) saturate(${(1 + 0.4 * moon).toFixed(2)}) drop-shadow(0 1px 2px rgba(0, 0, 0, 0.7))`,
        };
        const moonStyle: React.CSSProperties = {
            opacity: moon,
            transform: `rotate(${(-40 * (1 - moon)).toFixed(1)}deg) scale(${(0.75 + moon * 0.25).toFixed(3)})`,
            filter: 'drop-shadow(0 0 4px rgba(170, 200, 255, 0.85)) drop-shadow(0 1px 2px rgba(0, 0, 0, 0.5))',
        };
        const shade = (src: string, d: number): React.CSSProperties => ({ height: `${shadeHeightPercent(src, d).toFixed(2)}%` });

        return (
            <div className={clsx(s.dayNight, 'noselect')} title={title}>
                <div className={s.dayNight__body} style={sunStyle}>
                    <img className={clsx(s.dayNight__img, 'nodrag')} src={sunImg} alt="" />
                    <div className={s.dayNight__shade} style={shade(sunImg, dark.sun)}>
                        <img className={clsx(s.dayNight__img, s.dayNight__img_dark, 'nodrag')} src={sunImg} alt="" />
                    </div>
                </div>
                <div className={s.dayNight__body} style={moonStyle}>
                    <img className={clsx(s.dayNight__img, 'nodrag')} src={moonImg} alt="" />
                    <div className={s.dayNight__shade} style={shade(moonImg, dark.moon)}>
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
