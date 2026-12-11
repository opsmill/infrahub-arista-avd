import { ProxiedSignInPage } from '@backstage/core-components';
import { createFrontendModule } from '@backstage/frontend-plugin-api';
import { SignInPageBlueprint } from '@backstage/plugin-app-react';

/**
 * Set by Backstage's standard guest sign-in page when a sign-in through the
 * auth backend fails once (for example while the portal restarts) and the
 * visitor accepts the "legacy guest token" fallback. That identity carries no
 * token, so every API call of this portal answers 401 "Missing credentials".
 */
const LEGACY_GUEST_FLAG = 'enableLegacyGuestToken';

/**
 * Signs every visitor in as the guest user through the auth backend, without
 * a button and without the legacy guest fallback. When the backend cannot be
 * reached, the page shows the error and a retry, instead of continuing
 * without credentials.
 */
export const guestSignInPage = SignInPageBlueprint.make({
  params: {
    loader: async () => props => {
      window.localStorage.removeItem(LEGACY_GUEST_FLAG);
      return <ProxiedSignInPage {...props} provider="guest" />;
    },
  },
});

export const signInModule = createFrontendModule({
  pluginId: 'app',
  extensions: [guestSignInPage],
});
