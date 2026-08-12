<#import "template.ftl" as layout>
<#import "panel.ftl" as panel>
<@layout.registrationLayout displayMessage=!messagesPerField.existsError('username'); section>
    <#if section = "header">
        ${msg("emailForgotTitle")}
    <#elseif section = "form">
        <#assign resetSubtitle = msg("emailInstruction")>
        <#if realm.duplicateEmailsAllowed>
            <#assign resetSubtitle = msg("emailInstructionUsername")>
        </#if>

        <@panel.brandedPanel icon="mail" title=msg("emailForgotTitle") subtitle=resetSubtitle>
            <form id="kc-reset-password-form" action="${url.loginAction}" method="post" class="space-y-5">
                <div>
                    <label for="username" class="block text-sm font-medium text-gray-700 mb-1.5">
                        <#if !realm.loginWithEmailAllowed>${msg("username")}<#elseif !realm.registrationEmailAsUsername>${msg("usernameOrEmail")}<#else>${msg("email")}</#if>
                    </label>
                    <input type="text" id="username" name="username" autofocus
                        value="${(auth.attemptedUsername!'')}"
                        aria-invalid="<#if messagesPerField.existsError('username')>true</#if>"
                        class="input-field w-full px-4 py-2.5 border border-gray-200 rounded-xl text-gray-900 placeholder-gray-400 text-sm" />
                    <#if messagesPerField.existsError('username')>
                        <span id="input-error-username" class="mt-1.5 block text-sm text-red-600" aria-live="polite">
                            ${kcSanitize(messagesPerField.get('username'))?no_esc}
                        </span>
                    </#if>
                </div>

                <button type="submit" class="btn-login w-full py-3 rounded-xl font-semibold text-[15px] text-white">
                    ${msg("doSubmit")}
                </button>

                <p class="text-center text-sm">
                    <a href="${url.loginUrl}" class="text-primary hover:text-primary-hover font-medium">${kcSanitize(msg("backToLogin"))?no_esc}</a>
                </p>
            </form>
        </@panel.brandedPanel>
    </#if>
</@layout.registrationLayout>
