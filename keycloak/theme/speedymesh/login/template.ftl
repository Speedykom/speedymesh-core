<#macro registrationLayout bodyClass="" displayInfo=false displayMessage=true displayRequiredFields=false>
<!DOCTYPE html>
<html>
<head>
    <meta charset="utf-8">
    <meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />
    <meta name="robots" content="noindex, nofollow">

    <#if properties.meta?has_content>
        <#list properties.meta?split(' ') as meta>
            <meta name="${meta?split('==')[0]}" content="${meta?split('==')[1]}"/>
        </#list>
    </#if>
    <title>${msg("loginTitle",(realm.displayName!''))}</title>
    <script src="https://cdn.tailwindcss.com"></script>
    <script>
        // Map primary-* utilities onto the brand tokens from brand/tokens.css,
        // mirroring frontend/tailwind.config.js. Lets these templates use
        // text-primary / bg-primary / hover:bg-primary-hover with no brand
        // colour hardcoded anywhere in the theme.
        tailwind.config = {
            theme: {
                extend: {
                    colors: {
                        primary: {
                            DEFAULT: 'rgb(var(--color-primary) / <alpha-value>)',
                            hover: 'rgb(var(--color-primary-hover) / <alpha-value>)',
                            50: 'rgb(var(--color-primary-50) / <alpha-value>)',
                            100: 'rgb(var(--color-primary-100) / <alpha-value>)',
                        },
                    },
                },
            },
        };
    </script>
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
    <link rel="icon" href="${url.resourcesPath}/img/favicon.ico" />
    <#if properties.stylesCommon?has_content>
        <#list properties.stylesCommon?split(' ') as style>
            <link href="${url.resourcesCommonPath}/${style}" rel="stylesheet" />
        </#list>
    </#if>
    <#if properties.styles?has_content>
        <#list properties.styles?split(' ') as style>
            <link href="${url.resourcesPath}/${style}" rel="stylesheet" />
        </#list>
    </#if>
    <#if properties.scripts?has_content>
        <#list properties.scripts?split(' ') as script>
            <script src="${url.resourcesPath}/${script}" type="text/javascript"></script>
        </#list>
    </#if>
    <#if scripts??>
        <#list scripts as script>
            <script src="${script}" type="text/javascript"></script>
        </#list>
    </#if>
    <style>
        body {
            font-family: 'Inter', sans-serif;
            background-color: #f9fafb;
        }
        
        #kc-header, #kc-header-wrapper {
            display: none;
        }
        
        .alert-error {
            background-color: #fee2e2;
            border-left: 4px solid #ef4444;
            color: #b91c1c;
            padding: 12px;
            margin-bottom: 16px;
            border-radius: 4px;
        }
        
        .alert-success {
            background-color: #d1fae5;
            border-left: 4px solid #10b981;
            color: #065f46;
            padding: 12px;
            margin-bottom: 16px;
            border-radius: 4px;
        }
        
        .alert-warning {
            background-color: #fffbeb;
            border-left: 4px solid #f59e0b;
            color: #b45309;
            padding: 12px;
            margin-bottom: 16px;
            border-radius: 4px;
        }
        
        .alert-info {
            background-color: #e0f2fe;
            border-left: 4px solid #0ea5e9;
            color: #0369a1;
            padding: 12px;
            margin-bottom: 16px;
            border-radius: 4px;
        }
    </style>
</head>

<body class="bg-gray-50">
    <div class="flex min-h-screen flex-col">
        <#if displayMessage && message?has_content && (message.type != 'warning' || !isAppInitiatedAction??)>
            <div class="fixed top-4 right-4 z-50 w-96 alert-${message.type}">
                <div class="flex items-center">
                    <#if message.type = 'success'><span class="mr-2">✓</span></#if>
                    <#if message.type = 'warning'><span class="mr-2">⚠</span></#if>
                    <#if message.type = 'error'><span class="mr-2">✗</span></#if>
                    <#if message.type = 'info'><span class="mr-2">ℹ</span></#if>
                    <span>${kcSanitize(message.summary)?no_esc}</span>
                </div>
            </div>
        </#if>
        
        <#if realm.internationalizationEnabled && locale.supported?size gt 1>
            <style>
                @keyframes sm-in  { from{opacity:0;transform:scale(.95)} to{opacity:1;transform:scale(1)} }
                @keyframes sm-out { from{opacity:1;transform:scale(1)}  to{opacity:0;transform:scale(.95)} }
                #sm-lang-btn { background:none; border:none; padding:0; cursor:pointer; font-family:'Inter',sans-serif; }
                #sm-lang-btn:focus { outline:none; }
            </style>

            <#-- Derive a reliable 2-char code from each locale's URL (kc_locale=XX) -->
            <div style="position:fixed; top:20px; right:24px; z-index:100; display:inline-block; text-align:left;">

                <button type="button" id="sm-lang-btn"
                    class="flex items-center gap-2 text-gray-600 hover:text-gray-800 focus:outline-none">
                    <#-- Extract 2-char code from the current locale identifier -->
                    <span class="text-sm font-medium tracking-wide">${locale.current?upper_case?substring(0,2)}</span>
                    <#-- Find current locale's display label from the supported list -->
                    <span class="text-sm"><#list locale.supported as l><#if l.label?lower_case == locale.current?lower_case || l.url?contains("kc_locale=" + locale.current)>${l.label}</#if></#list></span>
                    <svg id="sm-lang-chevron" width="16" height="16" viewBox="0 0 24 24" fill="none"
                        stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"
                        style="transition:transform .1s ease-in;">
                        <path d="m6 9 6 6 6-6"/>
                    </svg>
                </button>

                <div id="sm-lang-menu" role="listbox"
                    class="absolute right-0 w-48 mt-2 origin-top-right bg-white rounded-xl shadow-lg z-50 border border-gray-100"
                    style="display:none; box-shadow:0 10px 15px -3px rgba(0,0,0,.1),0 4px 6px -2px rgba(0,0,0,.05),0 0 0 1px rgba(0,0,0,.05);">
                    <div class="py-2">
                        <#list locale.supported as l>
                        <#-- Extract 2-char code from the locale URL parameter -->
                        <#assign lcCode = "">
                        <#if l.url?contains("kc_locale=")>
                            <#assign lcCode = l.url?keep_after("kc_locale=")?keep_before_last("&")?upper_case?substring(0,2)>
                        <#else>
                            <#assign lcCode = l.label?upper_case?substring(0,2)>
                        </#if>
                        <a href="${l.url}" role="option"
                            class="sm-lang-item flex items-center w-full px-4 py-3 text-sm text-gray-700 transition-colors duration-150 <#if l.url?contains("kc_locale=" + locale.current)>font-medium text-gray-900</#if>"
                            style="text-decoration:none; font-family:'Inter',sans-serif;">
                            <div class="mr-3 w-6 h-6 flex items-center justify-center rounded-md bg-gray-100 text-xs font-bold">${lcCode}</div>
                            ${l.label}
                        </a>
                        </#list>
                    </div>
                </div>
            </div>

            <script>
                (function() {
                    var btn     = document.getElementById('sm-lang-btn');
                    var menu    = document.getElementById('sm-lang-menu');
                    var chevron = document.getElementById('sm-lang-chevron');
                    var open    = false;

                    document.querySelectorAll('.sm-lang-item').forEach(function(item) {
                        item.addEventListener('mouseenter', function() { this.style.background = '#f9fafb'; });
                        item.addEventListener('mouseleave', function() { this.style.background = ''; });
                    });

                    function show() {
                        open = true;
                        menu.style.display = 'block';
                        menu.style.animation = 'sm-in 100ms ease-out forwards';
                        chevron.style.transform = 'rotate(180deg)';
                    }
                    function hide() {
                        open = false;
                        menu.style.animation = 'sm-out 75ms ease-in forwards';
                        setTimeout(function() { if (!open) menu.style.display = 'none'; }, 75);
                        chevron.style.transform = '';
                    }

                    btn.addEventListener('click', function(e) {
                        e.stopPropagation();
                        open ? hide() : show();
                    });
                    document.addEventListener('click', function(e) {
                        if (!btn.contains(e.target) && !menu.contains(e.target)) hide();
                    });
                    document.addEventListener('keydown', function(e) {
                        if (e.key === 'Escape') hide();
                    });
                })();
            </script>
        </#if>
        
        <div class="flex-1">
            <#nested "form">
        </div>
        
        <#if auth?has_content && auth.showTryAnotherWayLink()>
            <div class="flex justify-center mt-4">
                <form id="kc-select-try-another-way-form" action="${url.loginAction}" method="post">
                    <input type="hidden" name="tryAnotherWay" value="on"/>
                    <a href="#" onclick="document.forms['kc-select-try-another-way-form'].submit();return false;" 
                       class="text-primary hover:underline">${msg("doTryAnotherWay")}</a>
                </form>
            </div>
        </#if>
        
        <#if displayInfo>
            <div class="mt-4">
                <#nested "info">
            </div>
        </#if>
    </div>
</body>
</html>
</#macro>
