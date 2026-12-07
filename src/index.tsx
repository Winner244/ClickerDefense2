// тестовая ситуация (/tests?run=...) — до модулей игры: подменяет localStorage
import './gameApp/gameSystems/TestMode';

import React from 'react';
import ReactDOM from 'react-dom';
import { Provider } from 'react-redux'
import { ConnectedRouter } from 'connected-react-router';
import { createBrowserHistory } from 'history';

import configureStore from './reactApp/store/configureStore';

import * as RoutesModule from './routes';
import {App} from './reactApp/App';

import './common.css';
import './fonts.css';

// Create browser history to use in the Redux store
App.History = createBrowserHistory();

// Get the application-wide store instance, prepopulating with state from the server where available.
App.Store = configureStore(App.History);

// Заголовок вкладки браузера — по текущей локали
const applyPageTitle = () => {
  const title = App.Store.getState().settings?.language.PageTitle;
  if (title && document.title !== title) {
    document.title = title;
  }
};
applyPageTitle();
App.Store.subscribe(applyPageTitle);

ReactDOM.render(
  <React.StrictMode>
    <Provider store={App.Store}>
      <ConnectedRouter history={App.History} children={RoutesModule.routes} />
    </Provider>
  </React.StrictMode>,
  document.getElementById('react')
);