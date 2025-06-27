<#import "template.ftl" as layout>
<@layout.registrationLayout displayInfo=social.displayInfo displayRequiredFields=(realm.password && social.providers??); section>
    <#if section = "header">
        ${msg("doLogIn")}
    <#elseif section = "form">
    <div class="bg-white">
        <div class="h-[10vh] mx-10 my-2">
                <img src="${url.resourcesPath}/speedykom.png" width="170" height="170" alt="SpeedyMesh" />
            </div>
        <div class="flex min-h-screen flex-col items-center justify-center bg-white">
            <div class="flex flex-col md:flex-row items-center gap-4 md:gap-x-40 p-4 md:p-0">
                <div class="max-w-2xl">
                    <div class="space-y-2 text-center md:text-left">
                        <h1 class="text-2xl md:text-3xl font-bold text-[#000000] overflow-hidden whitespace-nowrap">Welcome To SpeedyMesh</h1>
                    </div>
                </div>
                <div class="w-full max-w-md">
                    <div class="bg-white p-6 md:p-8 rounded-lg w-full space-y-4">
                        <h2 class="text-2xl font-semibold mb-6 text-[#000000]">Log In</h2>
                        <#if realm.password>
                            <form id="kc-form-login" onsubmit="login.disabled = true; return true;" action="${url.loginAction}" method="post">
                                <div class="space-y-4">
                                    <div>
                                        <label for="username" class="block font-medium mb-2 text-[#8A8A8A]">
                                            <#if !realm.loginWithEmailAllowed>${msg("username")}<#elseif !realm.registrationEmailAsUsername>${msg("usernameOrEmail")}<#else>${msg("email")}</#if>
                                        </label>
                                        <#if usernameEditDisabled??>
                                            <input tabindex="1" id="username" class="w-full px-4 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-[#3B81F5] focus:outline-none text-gray-800 placeholder:text-gray-400" name="username" value="${(login.username!'')}" type="text" disabled placeholder="${msg("username")}" />
                                        <#else>
                                            <input tabindex="1" id="username" class="w-full px-4 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-[#3B81F5] focus:outline-none text-gray-800 placeholder:text-gray-400" name="username" value="${(login.username!'')}" type="text" autocomplete="off" placeholder="${msg("username")}" />
                                        </#if>
                                    </div>
                                    <div>
                                        <label for="password" class="block font-medium mb-2 text-[#8A8A8A]">${msg("password")}</label>
                                        <input tabindex="2" id="password" class="w-full px-4 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-[#3B81F5] focus:outline-none text-black" name="password" type="password" autocomplete="off" placeholder="${msg("password")}" />
                                    </div>

                                    <#if realm.rememberMe && !usernameEditDisabled??>
                                        <div class="flex items-center">
                                            <#if login.rememberMe??>
                                                <input tabindex="3" id="rememberMe" name="rememberMe" type="checkbox" checked class="h-4 w-4 text-[#3B81F5] focus:ring-[#3B81F5]">
                                            <#else>
                                                <input tabindex="3" id="rememberMe" name="rememberMe" type="checkbox" class="h-4 w-4 text-[#3B81F5] focus:ring-[#3B81F5]">
                                            </#if>
                                        </div>
                                    </#if>

                                    <div>
                                        <input type="hidden" id="id-hidden-input" name="credentialId" <#if auth.selectedCredential?has_content>value="${auth.selectedCredential}"</#if>/>

                                        <input 
                                            tabindex="4"
                                            class="w-full bg-[#3B81F5] text-white py-2.5 px-5 text-sm font-medium rounded-lg shadow-sm hover:bg-[#2F6DE4] focus:outline-none focus:ring-2 focus:ring-[#82ACFA] transition-all duration-200 ease-in-out"
                                            name="login"
                                            id="kc-login"
                                            type="submit"
                                            value="${msg("doLogIn")}"
                                        />

                                    </div>
                                </div>
                            </form>
                        </#if>
                    </div>
                    <#if realm.password && social.providers??>
                        <div class="mt-4 bg-white p-6 rounded-lg shadow-md">
                            <h3 class="text-center mb-4">${msg("identity-provider-login-label")}</h3>
                            <ul class="flex flex-wrap justify-center gap-3">
                                <#list social.providers as p>
                                    <li>
                                        <a href="${p.loginUrl}" id="zocial-${p.alias}" class="flex items-center justify-center px-4 py-2 border border-gray-300 rounded-md hover:bg-gray-50">
                                            <span>${p.displayName}</span>
                                        </a>
                                    </li>
                                </#list>
                            </ul>
                        </div>
                    </#if>
                </div>
            </div>
        </div>
        <#elseif section = "info" >
            <#if realm.password && realm.registrationAllowed && !registrationDisabled??>
                <div class="text-center mt-4">
                    <span>${msg("noAccount")} <a tabindex="6" href="${url.registrationUrl}" class="text-[#3B81F5] hover:underline">${msg("doRegister")}</a></span>
                </div>
            </#if>
        </#if>
    </div>
</@layout.registrationLayout>
