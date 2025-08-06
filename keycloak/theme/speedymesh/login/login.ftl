<#import "template.ftl" as layout>
<@layout.registrationLayout displayInfo=social.displayInfo displayRequiredFields=(realm.password && social.providers??); section>
    <#if section = "header">
        ${msg("doLogIn")}
    <#elseif section = "form">
    <div class="min-h-screen bg-white flex flex-col lg:flex-row">
        <div class="flex-1 flex items-center justify-center px-4 sm:px-6 lg:px-8 xl:px-16 py-8 lg:py-0">
            <div class="max-w-lg w-full text-center lg:text-left">
                <h1 class="text-2xl sm:text-3xl lg:text-4xl font-bold text-black mb-4">SpeedyMesh</h1>
                <p class="text-gray-600 text-sm sm:text-base leading-relaxed whitespace-nowrap">
                    ${msg("welcomeText")}
                </p>
                <p class="text-gray-600 text-sm sm:text-base leading-relaxed whitespace-nowrap">
                    ${msg("welcomeText2")}
                </p>
            </div>
        </div>

        <div class="flex-1 flex items-center justify-center px-4 sm:px-6 lg:px-8 xl:px-16 py-8 lg:py-0">
            <div class="w-full max-w-md">
                <div class="p-4 sm:p-6 rounded-lg">
                    <h2 class="text-lg sm:text-xl font-semibold mb-4 sm:mb-6 text-black">${msg("doLogIn")}</h2>
                    
                    <#if realm.password>
                        <form id="kc-form-login" onsubmit="login.disabled = true; return true;" action="${url.loginAction}" method="post">
                            <div class="space-y-4">
                                <div>
                                    <label for="username" class="block text-sm font-medium text-gray-700 mb-2">
                                        ${msg("username")}
                                    </label>
                                    <#if usernameEditDisabled??>
                                        <input 
                                            tabindex="1" 
                                            id="username" 
                                            class="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-[#56A09A] focus:border-[#56A09A] outline-none text-gray-900 placeholder:text-gray-400 text-sm sm:text-base" 
                                            name="username" 
                                            value="${(login.username!'')}" 
                                            type="text" 
                                            disabled 
                                            placeholder="${msg("username")}" 
                                        />
                                    <#else>
                                        <input 
                                            tabindex="1" 
                                            id="username" 
                                            class="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-[#56A09A] focus:border-[#56A09A] outline-none text-gray-900 placeholder:text-gray-400 text-sm sm:text-base" 
                                            name="username" 
                                            value="${(login.username!'')}" 
                                            type="text" 
                                            autocomplete="off" 
                                            placeholder="${msg("username")}" 
                                        />
                                    </#if>
                                </div>

                                <div>
                                    <label for="password" class="block text-sm font-medium text-gray-700 mb-2">
                                        ${msg("password")}
                                    </label>
                                    <input 
                                        tabindex="2" 
                                        id="password" 
                                        class="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-[#56A09A] focus:border-[#56A09A] outline-none text-gray-900 placeholder:text-gray-400 text-sm sm:text-base" 
                                        name="password" 
                                        type="password" 
                                        autocomplete="off" 
                                        placeholder="${msg("password")}" 
                                    />
                                </div>

                                <div>
                                    <input type="hidden" id="id-hidden-input" name="credentialId" <#if auth.selectedCredential?has_content>value="${auth.selectedCredential}"</#if>/>
                                    <input 
                                        tabindex="4"
                                        class="w-full bg-[#56A09A] text-white py-2 px-4 text-sm font-medium rounded-md hover:bg-[#4A8B86] focus:outline-none focus:ring-2 focus:ring-[#56A09A] focus:ring-offset-2 transition-colors duration-200"
                                        name="login"
                                        id="kc-login"
                                        type="submit"
                                        value="${msg("doLogIn")}"
                                    />
                                </div>
                            </div>
                        </form>
                    </#if>

                    <#if realm.password && social.providers??>
                        <div class="mt-6 sm:mt-8">
                            <div class="relative">
                                <div class="absolute inset-0 flex items-center">
                                    <div class="w-full border-t border-gray-300"></div>
                                </div>
                                <div class="relative flex justify-center text-sm">
                                    <span class="px-2 bg-white text-gray-500">${msg("identity-provider-login-label")}</span>
                                </div>
                            </div>
                            <div class="mt-4 sm:mt-6 flex flex-col space-y-3">
                                <#list social.providers as p>
                                    <a 
                                        href="${p.loginUrl}" 
                                        id="zocial-${p.alias}" 
                                        class="w-full flex items-center justify-center px-4 py-2 border border-gray-300 rounded-lg text-sm font-medium text-gray-700 bg-white hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-[#56A09A] focus:ring-offset-2 transition-colors duration-200"
                                    >
                                        ${p.displayName}
                                    </a>
                                </#list>
                            </div>
                        </div>
                    </#if>
                </div>
            </div>
        </div>
    </div>
    <#elseif section = "info">
        <#if realm.password && realm.registrationAllowed && !registrationDisabled??>
            <div class="text-center mt-6">
                <span class="text-gray-600 text-sm sm:text-base">
                    ${msg("noAccount")} 
                    <a tabindex="6" href="${url.registrationUrl}" class="text-[#56A09A] hover:text-[#4A8B86] font-medium">
                        ${msg("doRegister")}
                    </a>
                </span>
            </div>
        </#if>
    </#if>
</@layout.registrationLayout>
