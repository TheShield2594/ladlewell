import { userCount } from '$lib/server/auth';
import { siteSettings } from '$lib/server/settings';
import { exploreEnabled } from '$lib/server/explore';

/** The public front page: what Ladlewell is, with the way in that fits this server. */
export const load = ({ locals }) => ({
	signedIn: !!locals.user,
	firstRun: userCount() === 0,
	allowSignup: siteSettings().allowSignup,
	explore: exploreEnabled()
});
