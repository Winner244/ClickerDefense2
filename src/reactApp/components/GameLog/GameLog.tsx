import * as React from 'react';
import { connect } from 'react-redux';
import clsx from 'clsx';

import { ApplicationState } from '../../store';
import * as SettingsStore from '../../store/SettingsStore';

import { GameLog as GameLogStore, GameLogEntry } from '../../../gameApp/gamer/GameLog';

import s from './GameLog.module.scss';

type Props = SettingsStore.SettingsState & SettingsStore.SettingsAction;

type State = {
    entries: GameLogEntry[];
    collapsed: boolean;
};

/** Сколько последних событий показываем */
const VISIBLE_ENTRIES = 8;

/** Ключ localStorage: свёрнут ли журнал */
const LS_COLLAPSED_KEY = 'gameLogCollapsed';

/** По умолчанию (пока игрок не выбрал) журнал свёрнут */
function loadCollapsed(): boolean {
    try {
        return localStorage.getItem(LS_COLLAPSED_KEY) !== '0';
    } catch {
        return true;
    }
}

function saveCollapsed(collapsed: boolean): void {
    try {
        localStorage.setItem(LS_COLLAPSED_KEY, collapsed ? '1' : '0');
    } catch {
        //хранилище недоступно — состояние просто не запомнится
    }
}

/** Журнал событий справа внизу: кто кого убил, кто кого приручил, время с секундами */
class GameLog extends React.Component<Props, State> {
    state: State = { entries: GameLogStore.entries, collapsed: loadCollapsed() };

    private unsubscribe?: () => void;

    componentDidMount() {
        this.unsubscribe = GameLogStore.subscribe(() => this.setState({ entries: GameLogStore.entries }));
    }

    componentWillUnmount() {
        this.unsubscribe?.();
    }

    private setCollapsed(collapsed: boolean) {
        saveCollapsed(collapsed);
        this.setState({ collapsed });
    }

    private static formatTime(time: number): string {
        const d = new Date(time);
        const two = (n: number) => (n < 10 ? '0' : '') + n;
        return `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
    }

    private text(entry: GameLogEntry): string {
        const lang = this.props.language.GameLog;
        const actor = lang.Actors[entry.actor] ?? entry.actor;
        const victim = lang.Victims[entry.victim] ?? entry.victim;
        switch (entry.type) {
            case 'tame':
                return lang.TameText.replace('{0}', actor).replace('{1}', victim);
            case 'starve':
                return lang.StarvedText.replace('{0}', actor);
            default:
                return lang.KillText.replace('{0}', actor).replace('{1}', victim);
        }
    }

    render() {
        const entries = this.state.entries.slice(-VISIBLE_ENTRIES);
        const lang = this.props.language.GameLog;
        if (!this.props.showGameLog) {
            return null;
        }
        if (this.state.collapsed) {
            return (
                <div className={clsx(s.gameLog, s.gameLog_collapsed, 'noselect')}>
                    <span className={s.gameLog__expand} onClick={() => this.setCollapsed(false)}>{lang.Title}</span>
                    <button
                        type="button"
                        className={s.gameLog__close}
                        title={lang.Close}
                        aria-label={lang.Close}
                        onClick={() => this.props.setShowGameLog(false)}
                    >
                        ×
                    </button>
                </div>
            );
        }
        return (
            <div className={clsx(s.gameLog, 'noselect')}>
                <button
                    type="button"
                    className={s.gameLog__collapse}
                    title={lang.Collapse}
                    aria-label={lang.Collapse}
                    onClick={() => this.setCollapsed(true)}
                >
                    –
                </button>
                <div className={s.gameLog__title}>{lang.Title}</div>
                {entries.map(e => (
                    <div key={e.id} className={clsx(s.gameLog__row, e.isLoss && s.gameLog__row_loss, e.type === 'tame' && s.gameLog__row_tame)}>
                        <span className={s.gameLog__time}>{GameLog.formatTime(e.time)}</span>
                        <span>{this.text(e)}</span>
                    </div>
                ))}
            </div>
        );
    }
}

export default connect(
    (state: ApplicationState) => ({ ...state.settings }),
    SettingsStore.actionCreators
)(GameLog);
