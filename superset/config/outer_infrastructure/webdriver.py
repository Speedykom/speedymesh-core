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
