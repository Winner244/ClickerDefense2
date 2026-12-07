import * as React from 'react';
import { connect } from 'react-redux';

import { ApplicationState } from '../../store';
import * as MenuStore from './MenuStore';
import * as SettingsStore from '../../store/SettingsStore';

import { App } from '../../App';

import { Mouse } from '../../../gameApp/gamer/Mouse';
import { Keypad } from '../../../gameApp/gamer/Keypad';

import { Game } from '../../../gameApp/gameSystems/Game';
import { AudioSystem } from '../../../gameApp/gameSystems/AudioSystem';

import { SettingsModal } from '../SettingsModal/SettingsModal';
import { MenuModal } from '../MenuModal/MenuModal';

import './Menu.scss';

import SelectingSoundUrl from '../../../assets/sounds/menu/selecting.mp3';

interface IState {
  view: 'main' | 'settings' | 'help';
}

interface OwnProps {
  isOpen?: boolean;
}

type Props =
  MenuStore.MenuState
  & MenuStore.MenuAction
  & SettingsStore.SettingsState
  & SettingsStore.SettingsAction
  & OwnProps;

export class Menu extends React.Component<Props, IState> {

  constructor(props: Props) {
    super(props);

    this.state = {
      view: 'main'
    };
  }

  static loadSelectSound() {
    AudioSystem.load(SelectingSoundUrl);
  }

  static show(): void {
    Menu.playSoundSelect();
    App.Store.dispatch(MenuStore.actionCreators.open());
  }

  static hide(): void {
    Menu.playSoundSelect();
    Game.isBlockMouseLogic = false;
    App.Store.dispatch(MenuStore.actionCreators.close());
  }

  private static playSoundSelect() {
    AudioSystem.play(Keypad.isEnter ? -1 : Mouse.x, SelectingSoundUrl, 20);
  }

  componentWillUpdate(nextProps: Props) {
    if (nextProps.isOpen !== this.props.isOpen) {
      if (this.state.view !== 'main') {
        this.setState({ view: 'main' });
      }
    }
  }

  onClickContinue() {
    Menu.playSoundSelect();
    this.props.close();
    Game.continue();
  }

  onClickOpenSettings() {
    Menu.playSoundSelect();
	this.setState({ view: this.state.view === 'settings' ? 'main' : 'settings' });
  }

  onClickOpenHelp() {
    Menu.playSoundSelect();
    this.setState({ view: this.state.view === 'help' ? 'main' : 'help' });
  }

  onClickBackFromSettings() {
    Menu.playSoundSelect();
    this.setState({ view: 'main' });
  }

  render() {
    return (
      <div>
        {this.props.isOpen
          ? <div className="menu noselect">
            <div className="menu__body">
              <div className="menu__title">
                {this.props.language.Menu.HeaderLabel}
              </div>
              <div className="menu__close" onClick={() => this.onClickContinue()}>
                <div className="menu__close-body">x</div>
              </div>

              <MenuModal
                isOpen={!!this.props.isOpen}
                view={this.state.view}
                language={this.props.language}
                onClickContinue={() => this.onClickContinue()}
                onClickOpenSettings={() => this.onClickOpenSettings()}
                onClickOpenHelp={() => this.onClickOpenHelp()}
                onClickBackFromSettings={() => this.onClickBackFromSettings()}
              />
            </div>

            {this.state.view === 'settings'
              ? <div className='menu__settingsPanel'>
                <div className='menu__settingsBody'>
                  <div className='menu__settingsTitle'>
                    {this.props.language.Menu.Settings.HeaderLabel}
                  </div>

				  <div className="menu__settingsClose" onClick={() => this.onClickBackFromSettings()}>
					<div className="menu__close-body">x</div>
				  </div>

                  <SettingsModal
                    language={this.props.language}
                    languageCode={this.props.languageCode}
                    soundsVolumePercent={this.props.soundsVolumePercent}
                    setLanguageCode={this.props.setLanguageCode}
                    setSoundsVolumePercent={this.props.setSoundsVolumePercent}
                    showGameLog={this.props.showGameLog}
                    setShowGameLog={this.props.setShowGameLog}
                  />
                </div>
              </div>
              : null
            }

            {this.state.view === 'help'
              ? <div className='menu__helpPanel'>
                <div className='menu__helpBody'>
                  <div className='menu__helpTitle'>
                    {this.props.language.Menu.Help.HeaderLabel}
                  </div>

                  <div className="menu__helpClose" onClick={() => this.setState({ view: 'main' })}>
                    <div className="menu__close-body">x</div>
                  </div>

                  <ul className='menu__helpText'>
                    {[
                      this.props.language.Menu.Help.TextEscMenu,
                      this.props.language.Menu.Help.TextMoveCamera,
                      this.props.language.Menu.Help.TextInteract,
                      this.props.language.Menu.Help.TextSelectUnits,
                      this.props.language.Menu.Help.TextUnitOrders,
                      this.props.language.Menu.Help.TextUnitKeyControl,
                      this.props.language.Menu.Help.TextCreatureInfo,
                      this.props.language.Menu.Help.TextPause,
                      this.props.language.Menu.Help.TextRotateBuilding
                    ].map((text, i) => <li key={i} className='menu__helpItem'>{text}</li>)}
                  </ul>
                </div>
              </div>
              : null
            }
          </div>
          : null
        }

        {this.props.isOpen
          ? <div className='menu__footer'>
            <a className='menu__footer-link-version' target="_blank" rel="noreferrer" href='https://gitlab.com/sanek244/clickerdefense2'>v0</a>
            <a className='menu__footer-link-author' target="_blank" rel="noreferrer" href='https://vk.com/aleksandr_winner'>© winner</a>
          </div>
          : null
        }
      </div>
    );
  }
}

export default connect(
  (state: ApplicationState, ownProps: OwnProps) => {
    return {
      ...(state.menu as MenuStore.MenuState),
      ...(state.settings as SettingsStore.SettingsState),
      ...ownProps
    };
  },
  { ...MenuStore.actionCreators, ...SettingsStore.actionCreators }
)(Menu);
