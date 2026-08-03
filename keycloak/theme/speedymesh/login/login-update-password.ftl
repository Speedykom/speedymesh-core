<#import "template.ftl" as layout>
<#import "panel.ftl" as panel>
<@layout.registrationLayout displayMessage=!messagesPerField.existsError('password','password-confirm'); section>
    <#if section = "header">
        ${msg("updatePasswordTitle")}
    <#elseif section = "form">
        <@panel.brandedPanel icon="lock" title=msg("updatePasswordTitle") subtitle=msg("resetPasswordMessage")>
            <form id="kc-passwd-update-form" action="${url.loginAction}" method="post" class="space-y-5">
                <input type="text" id="username" name="username" value="${username}" autocomplete="username"
                       readonly="readonly" style="display:none;"/>
                <input type="password" id="password" name="password" autocomplete="current-password" style="display:none;"/>

                <div>
                    <label for="password-new" class="block text-sm font-medium text-gray-700 mb-1.5">${msg("passwordNew")}</label>
                    <div class="relative">
                        <input type="password" id="password-new" name="password-new" autofocus autocomplete="new-password"
                            aria-invalid="<#if messagesPerField.existsError('password','password-confirm')>true</#if>"
                            class="input-field w-full px-4 py-2.5 border border-gray-200 rounded-xl text-gray-900 placeholder-gray-400 text-sm pr-10" />
                        <button type="button" onclick="togglePwd('password-new','eye-icon-new')" class="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                            <svg id="eye-icon-new" class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                                <path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/>
                                <path stroke-linecap="round" stroke-linejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/>
                            </svg>
                        </button>
                    </div>
                    <#if messagesPerField.existsError('password')>
                        <span id="input-error-password" class="mt-1.5 block text-sm text-red-600" aria-live="polite">
                            ${kcSanitize(messagesPerField.get('password'))?no_esc}
                        </span>
                    </#if>
                </div>

                <div>
                    <label for="password-confirm" class="block text-sm font-medium text-gray-700 mb-1.5">${msg("passwordConfirm")}</label>
                    <div class="relative">
                        <input type="password" id="password-confirm" name="password-confirm" autocomplete="new-password"
                            aria-invalid="<#if messagesPerField.existsError('password-confirm')>true</#if>"
                            class="input-field w-full px-4 py-2.5 border border-gray-200 rounded-xl text-gray-900 placeholder-gray-400 text-sm pr-10" />
                        <button type="button" onclick="togglePwd('password-confirm','eye-icon-confirm')" class="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                            <svg id="eye-icon-confirm" class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                                <path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/>
                                <path stroke-linecap="round" stroke-linejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/>
                            </svg>
                        </button>
                    </div>
                    <#if messagesPerField.existsError('password-confirm')>
                        <span id="input-error-password-confirm" class="mt-1.5 block text-sm text-red-600" aria-live="polite">
                            ${kcSanitize(messagesPerField.get('password-confirm'))?no_esc}
                        </span>
                    </#if>
                </div>

                <#if isAppInitiatedAction??>
                    <div class="flex items-center">
                        <input type="checkbox" id="logout-sessions" name="logout-sessions" value="on" checked
                            class="h-4 w-4 rounded border-gray-300 text-teal-600 focus:ring-teal-500" />
                        <label for="logout-sessions" class="ml-2 text-sm text-gray-600">${msg("logoutOtherSessions")}</label>
                    </div>
                </#if>

                <#if isAppInitiatedAction??>
                    <div class="flex gap-3">
                        <button type="submit" name="cancel-aia" value="true" class="btn-ghost flex-1 py-3 rounded-xl font-semibold text-[15px]">
                            ${msg("doCancel")}
                        </button>
                        <button type="submit" class="btn-login flex-1 py-3 rounded-xl font-semibold text-[15px] text-white">
                            ${msg("doSubmit")}
                        </button>
                    </div>
                <#else>
                    <button type="submit" class="btn-login w-full py-3 rounded-xl font-semibold text-[15px] text-white">
                        ${msg("doSubmit")}
                    </button>
                </#if>
            </form>
        </@panel.brandedPanel>
    </#if>
</@layout.registrationLayout>
