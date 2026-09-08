# Screenshot & async report settings
SCREENSHOT_LOCATE_WAIT = 100
SCREENSHOT_LOAD_WAIT = 600
FAB_ADD_SECURITY_API = True

WEBDRIVER_TYPE = "chrome"
WEBDRIVER_BASEURL = "http://superset:8088"
WEBDRIVER_OPTION_ARGS = [
    "--force-device-scale-factor=2.0",
    "--high-dpi-support=2.0",
    "--headless",
    "--disable-gpu",
    "--disable-dev-shm-usage",
    "--no-sandbox",
    "--disable-setuid-sandbox",
    "--disable-extensions",
    "--whitelisted-ips="
]


def _oauth_safe_webdriver_auth(driver, user):
    """Authenticate the headless screenshot browser without going through Keycloak.

    Superset's default MachineAuthProvider visits ``/login/`` and then injects a
    forged session cookie into the browser (see
    ``superset.utils.machine_auth.MachineAuthProvider.authenticate_webdriver``).
    With ``AUTH_TYPE = AUTH_OAUTH`` that ``/login/`` request immediately 302s to
    Keycloak, so by the time the cookie is added the browser has navigated off
    Superset's own origin and Chrome rejects it with "invalid cookie domain" --
    dashboard/chart thumbnails and scheduled reports can never render.

    ``/health`` is served without triggering the OAuth redirect, so visiting it
    first keeps the browser on Superset's own host and the forged session
    cookie can be attached there instead.
    """
    from superset.utils.machine_auth import MachineAuthProvider
    from superset.utils.urls import headless_url

    driver.get(headless_url("/health"))
    driver.delete_all_cookies()

    for cookie_name, cookie_val in MachineAuthProvider.get_auth_cookies(user).items():
        driver.add_cookie({"name": cookie_name, "value": cookie_val})

    return driver


WEBDRIVER_AUTH_FUNC = _oauth_safe_webdriver_auth
