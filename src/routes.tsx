import * as React from 'react';
import { Route } from 'react-router-dom';
import { Switch } from 'react-router'

import Layout from './reactApp/components/Layout/Layout';
import MainPage from './reactApp/pages/Main/MainPage';
import TestPage from './reactApp/pages/Test/TestPage';
import EditMapPage from './reactApp/pages/EditMap/EditMapPage';
import BuildingsSettingsPage from './reactApp/pages/BuildingsSettings/BuildingsSettingsPage';

export const routes = <div>
    <Layout>
        <Switch>
            <Route exact path='/' component={MainPage} />
            <Route exact path='/test' component={TestPage} />
            <Route exact path='/test.html' component={TestPage} />
            <Route exact path='/editMap' component={EditMapPage} />
            <Route exact path='/buildings' component={BuildingsSettingsPage} />
        </Switch>
    </Layout>
</div>;
