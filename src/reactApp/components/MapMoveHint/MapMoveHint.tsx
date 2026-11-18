import * as React from 'react';
import { connect } from 'react-redux';
import clsx from 'clsx';

import { ApplicationState } from '../../store';
import * as SettingsStore from '../../store/SettingsStore';

import { Camera } from '../../../gameApp/gameSystems/Camera';

import s from './MapMoveHint.module.scss';

type Props = SettingsStore.SettingsState;

type State = {
    isHidden: boolean;
};

/** Ключ в sessionStorage: игрок уже двигал карту — подсказку больше не показываем до нового захода */
const STORAGE_KEY = 'MapMoveHint.isHidden';

/** Подсказка под кнопкой меню: как двигать карту. Горит, пока игрок сам не сдвинет карту. */
class MapMoveHint extends React.Component<Props, State> {
    state: State = { isHidden: sessionStorage.getItem(STORAGE_KEY) === 'true' };

    private unsubscribe?: () => void;

    componentDidMount() {
        if (!this.state.isHidden) {
            this.unsubscribe = Camera.subscribeUserMove(this.onUserMove);
        }
    }

    componentWillUnmount() {
        this.unsubscribe?.();
    }

    private onUserMove = () => {
        sessionStorage.setItem(STORAGE_KEY, 'true');
        this.unsubscribe?.();
        this.unsubscribe = undefined;
        this.setState({ isHidden: true });
    };

    render() {
        if (this.state.isHidden) {
            return null;
        }
        return (
            <div className={clsx(s.mapMoveHint, 'noselect')}>
                {this.props.language.TopHeader.MapMoveHint}
            </div>
        );
    }
}

export default connect(
    (state: ApplicationState) => ({ ...state.settings }),
    SettingsStore.actionCreators
)(MapMoveHint);
