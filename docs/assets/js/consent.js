/* Analytics consent banner: shows in consent regions with no stored choice, and
   reopens from the header's Cookie settings control. The defaults and the
   region/timezone lists live in _includes/head-custom.html. */
(function () {
	function setupConsent() {
		var banner = document.getElementById('analytics-consent');
		var settings = document.querySelector('[data-cookie-settings]');
		var state = window.MBOT_ANALYTICS_CONSENT;
		var key = 'mbot-analytics-consent';
		var returnFocus = null;

		if (!banner) {
			return;
		}

		function openBanner(focus) {
			banner.hidden = false;
			if (focus) {
				var first = banner.querySelector('button');
				if (first) {
					first.focus();
				}
			}
		}

		function choose(value) {
			try {
				window.localStorage.setItem(key, value);
			} catch (e) {}
			if (typeof window.gtag === 'function') {
				window.gtag('consent', 'update', { 'analytics_storage': value });
			}
			banner.hidden = true;
			if (returnFocus) {
				returnFocus.focus();
				returnFocus = null;
			}
		}

		banner.addEventListener('click', function (event) {
			var button = event.target.closest('[data-consent]');
			if (button) {
				choose(button.getAttribute('data-consent'));
			}
		});

		if (settings) {
			settings.addEventListener('click', function (event) {
				event.preventDefault();
				try {
					window.localStorage.removeItem(key);
				} catch (e) {}
				returnFocus = settings;
				openBanner(true);
			});
		}

		if (state && state.timezoneRequiresConsent && !state.stored) {
			openBanner(false);
		}
	}

	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', setupConsent);
	} else {
		setupConsent();
	}
})();
