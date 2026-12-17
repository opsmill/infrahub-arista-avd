import { createApp } from '@backstage/frontend-defaults';
import { avdHomeModule } from '@internal/backstage-plugin-avd/alpha';
import { navModule } from './modules/nav';
import { signInModule } from './modules/signIn';

// Installed packages are discovered (app.packages: all): the catalog, home and
// scaffolder plugins, the Infrahub modules, the AVD pages and the AVD form
// fields. The AVD home widgets are a second feature of the AVD package, so
// they are listed here. The sign-in module replaces the standard guest page,
// whose legacy fallback leaves the browser without credentials.
export default createApp({
  features: [navModule, signInModule, avdHomeModule],
});
