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
            <div class="absolute top-4 right-4">
                <div class="relative">
                    <button type="button" class="flex items-center bg-white p-3 rounded-md border border-gray-300 shadow-md hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-[#00764B]" id="language-dropdown">
                        <span class="font-medium text-gray-800">${locale.current}</span>
                        <svg class="ml-2 h-4 w-4 text-gray-600" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor">
                            <path fill-rule="evenodd" d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" clip-rule="evenodd" />
                        </svg>
                    </button>

                    <div class="hidden absolute right-0 mt-2 w-48 bg-white border border-gray-300 rounded-md shadow-lg z-50 transition-all ease-in-out duration-200 transform scale-95 opacity-0" id="language-menu">
                        <ul class="py-2">
                            <#list locale.supported as l>
                                <li>
                                    <a href="${l.url}" class="block px-4 py-2 text-gray-700 hover:bg-gray-100 rounded-md">
                                        ${l.label}
                                    </a>
                                </li>
                            </#list>
                        </ul>
                    </div>
                </div>
            </div>

            <script>
                document.getElementById('language-dropdown').addEventListener('click', function() {
                    const languageMenu = document.getElementById('language-menu');
                    languageMenu.classList.toggle('hidden');

                    if (languageMenu.classList.contains('hidden')) {
                        languageMenu.classList.remove('scale-100', 'opacity-100');
                        languageMenu.classList.add('scale-95', 'opacity-0');
                    } else {
                        languageMenu.classList.remove('scale-95', 'opacity-0');
                        languageMenu.classList.add('scale-100', 'opacity-100');
                    }
                });

                document.addEventListener('click', function(event) {
                    const dropdownButton = document.getElementById('language-dropdown');
                    const languageMenu = document.getElementById('language-menu');
                    if (!dropdownButton.contains(event.target) && !languageMenu.contains(event.target)) {
                        languageMenu.classList.add('hidden');
                    }
                });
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
                       class="text-[#00764B] hover:underline">${msg("doTryAnotherWay")}</a>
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
