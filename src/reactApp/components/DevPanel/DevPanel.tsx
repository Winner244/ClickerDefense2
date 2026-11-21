import * as React from 'react';
import { connect } from 'react-redux';
import clsx from 'clsx';

import { ApplicationState } from '../../store';
import * as SettingsStore from '../../store/SettingsStore';

import { DayNight } from '../../../gameApp/gameSystems/DayNight';
import { Lighting } from '../../../gameApp/gameSystems/Lighting';
import { Sandbox } from '../../../gameApp/gameSystems/Sandbox';

import s from './DevPanel.module.scss';

/** Временная панель разработчика: работает только в development-сборке (в production не показывается и не слушает клавиши) */
export const IS_DEV_PANEL_ENABLED = process.env.NODE_ENV === 'development';

type Props = SettingsStore.SettingsState;

type State = {
    isOpen: boolean;
    cycleMs: number;
};

/**
 * Панель разработчика справа в игре, открывается/закрывается клавишей N.
 * Ползунок дня — перемотать время суток на любую позицию цикла.
 */
class DevPanel extends React.Component<Props, State> {
    private timer: number | undefined;

    constructor(props: Props) {
        super(props);
        this.state = { isOpen: false, cycleMs: 0 };
    }

    componentDidMount() {
        if (!IS_DEV_PANEL_ENABLED) {
            return;
        }
        document.addEventListener('keydown', this.onKeyDown);
        this.timer = window.setInterval(() => {
            if (this.state.isOpen) {
                this.setState({ cycleMs: Lighting.currentMs });
            }
        }, 200);
    }

    componentWillUnmount() {
        document.removeEventListener('keydown', this.onKeyDown);
        window.clearInterval(this.timer);
    }

    private onKeyDown = (e: KeyboardEvent) => {
        const t = e.target as HTMLElement | null;
        if (e.code !== 'KeyN' || Sandbox.isActive || (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT'))) {
            return; //в песочнице N переключает фазу (Lighting)
        }
        this.setState(prev => ({ isOpen: !prev.isOpen, cycleMs: Lighting.currentMs }));
    };

    private onDayTime = (ms: number) => {
        Lighting.setGameMs(ms);
        this.setState({ cycleMs: Lighting.currentMs });
    };

    private phaseLabel(): string {
        const lang = this.props.language.Sandbox;
        switch (DayNight.phase) {
            case 'dusk': return lang.PhaseDuskLabel;
            case 'night': return lang.PhaseNightLabel;
            case 'dawn': return lang.PhaseDawnLabel;
            default: return lang.PhaseDayLabel;
        }
    }

    render() {
        if (!IS_DEV_PANEL_ENABLED || !this.state.isOpen || Sandbox.isActive) {
            return null;
        }
        const lang = this.props.language.DevPanel;
        return <div className={clsx(s.devPanel, 'noselect')}>
            <div className={s.devPanel__title}>{lang.TitleLabel}</div>
            <div className={s.devPanel__hint}>{lang.HintLabel}</div>
            <div className={s.devPanel__sectionTitle}>{this.props.language.Sandbox.SectionDayPhaseLabel}</div>
            <input
                className={s.devPanel__slider}
                type='range'
                min={0}
                max={Lighting.cycleLengthMs - 1}
                step={1000}
                value={Math.round(this.state.cycleMs)}
                onChange={e => this.onDayTime(Number(e.target.value))}
                title={lang.DayTimeLabel}
                aria-label={lang.DayTimeLabel}
            />
            <div className={s.devPanel__phase}>{this.phaseLabel()}</div>
        </div>;
    }
}

export default connect(
    (state: ApplicationState) => ({ ...state.settings }),
    SettingsStore.actionCreators
)(DevPanel);
