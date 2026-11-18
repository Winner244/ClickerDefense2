import * as React from 'react';
import { connect } from 'react-redux';
import clsx from 'clsx';

import { ApplicationState } from '../../store';
import * as SettingsStore from '../../store/SettingsStore';

import s from './ActionsPanel.module.scss';

import hammerImg from '../../../assets/img/ui/actions/hammer.png';

import { Buildings } from '../../../gameApp/buildings/Buildings';
import { BuildingType } from '../../../gameApp/buildings/Building';

type Props = SettingsStore.SettingsState;

type ActionKey = 'build' | 'science';

type State = {
    active: ActionKey | null;
    isPlacing: boolean;
};

/** Иконка молотка (строительство) */
const HammerIcon = () => (
    <img className={clsx(s.actionsPanel__icon, 'nodrag')} src={hammerImg} alt="" aria-hidden="true" />
);

/** Иконка колбы (наука) */
const FlaskIcon = () => (
    <svg viewBox="0 0 64 64" className={s.actionsPanel__icon} aria-hidden="true">
        <path d="M22 6 H42 V11 H39 V26 L54 50 Q58 58 50 58 H14 Q6 58 10 50 L25 26 V11 H22 Z
                 M30 11 V28 L23 40 H41 L34 28 V11 Z" fillRule="evenodd" />
        <circle cx="47" cy="12" r="3" />
        <circle cx="52" cy="22" r="2" />
    </svg>
);

class ActionsPanel extends React.Component<Props, State> {
    state: State = { active: null, isPlacing: Buildings.isPlacing };

    private unsubscribe?: () => void;

    componentDidMount() {
        this.unsubscribe = Buildings.subscribe(() => this.setState({ isPlacing: Buildings.isPlacing }));
    }

    componentWillUnmount() {
        this.unsubscribe?.();
    }

    private onClick(key: ActionKey) {
        // TODO: окно науки
        Buildings.cancelPlacing();
        this.setState(prev => ({ active: prev.active === key ? null : key }));
    }

    /** Выбор строения: закрываем меню и переходим в режим размещения на карте */
    private onSelectBuilding(type: BuildingType) {
        this.setState({ active: null });
        Buildings.startPlacing(type);
    }

    private renderBuildMenu() {
        const lang = this.props.language.ActionsPanel;
        return (
            <div className={s.buildMenu}>
                <div className={s.buildMenu__title}>{lang.BuildMenuTitle}</div>
                <div className={s.buildMenu__list}>
                    {Buildings.available.map(type => {
                        const name = lang.Buildings[type.key] ?? type.key;
                        return (
                            <button
                                key={type.key}
                                className={s.buildMenu__item}
                                title={name}
                                onClick={() => this.onSelectBuilding(type)}
                            >
                                <img className={clsx(s.buildMenu__itemImage, 'nodrag')} src={type.imageUrl} alt="" />
                                <span className={s.buildMenu__itemName}>{name}</span>
                            </button>
                        );
                    })}
                </div>
            </div>
        );
    }

    private renderButton(key: ActionKey, label: string, icon: React.ReactNode) {
        return (
            <button
                className={clsx(s.actionsPanel__button, (this.state.active === key || (key === 'build' && this.state.isPlacing)) && s.actionsPanel__button_active)}
                title={label}
                aria-label={label}
                onClick={() => this.onClick(key)}
            >
                {icon}
            </button>
        );
    }

    render() {
        const lang = this.props.language.ActionsPanel;
        return (
            <div className={clsx(s.actionsPanel, 'noselect')}>
                {this.renderButton('build', lang.BuildButtonLabel, <HammerIcon />)}
                {this.renderButton('science', lang.ScienceButtonLabel, <FlaskIcon />)}
                {this.state.active === 'build' && this.renderBuildMenu()}
                {this.state.isPlacing && <div className={s.placingHint}>{lang.PlacingHint}</div>}
            </div>
        );
    }
}

export default connect(
    (state: ApplicationState) => ({ ...state.settings }),
    SettingsStore.actionCreators
)(ActionsPanel);
