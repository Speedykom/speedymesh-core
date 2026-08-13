<#macro brandedPanel icon="" title="" subtitle="">
<div class="sm-branded-shell">

    <!-- LEFT PANEL: Data Visualisation -->
    <div id="sm-vis-panel" class="flex-1 relative overflow-hidden">
        <canvas id="sm-canvas" class="absolute inset-0 w-full h-full"></canvas>
        <div class="sm-dot-grid absolute inset-0 pointer-events-none"></div>
        <div class="sm-scan-line absolute inset-x-0 h-24 pointer-events-none"></div>
    </div>

    <div id="sm-divider" style="width:1px;"></div>

    <!-- RIGHT PANEL: Form -->
    <div id="sm-form-panel" class="flex items-center justify-center bg-white" style="padding:40px 48px;">
        <div class="login-panel w-full mx-auto" style="max-width:440px;">

            <!-- Logo -->
            <div style="margin-bottom:32px;">
                <div class="brand-logo" role="img" aria-label="${realm.displayName!''}"></div>
            </div>

            <#if icon = "mail">
                <div class="icon-badge">
                    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M21.75 6.75v10.5a2.25 2.25 0 0 1-2.25 2.25h-15a2.25 2.25 0 0 1-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0 0 19.5 4.5h-15a2.25 2.25 0 0 0-2.25 2.25m19.5 0v.243a2.25 2.25 0 0 1-1.07 1.916l-7.5 4.615a2.25 2.25 0 0 1-2.36 0L3.32 8.91a2.25 2.25 0 0 1-1.07-1.916V6.75"/>
                    </svg>
                </div>
            <#elseif icon = "lock">
                <div class="icon-badge">
                    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M16.5 10.5V6.75a4.5 4.5 0 1 0-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 0 0 2.25-2.25v-6.75a2.25 2.25 0 0 0-2.25-2.25H6.75a2.25 2.25 0 0 0-2.25 2.25v6.75a2.25 2.25 0 0 0 2.25 2.25Z"/>
                    </svg>
                </div>
            </#if>

            <!-- Heading -->
            <div class="mb-8">
                <h2 class="text-2xl font-bold text-gray-900 mb-1">${title}</h2>
                <#if subtitle?has_content>
                    <p class="text-sm text-gray-500">${subtitle}</p>
                </#if>
            </div>

            <!-- Inline alert -->
            <#if message?has_content>
                <div class="mb-6 flex items-start gap-3 px-4 py-3 rounded-xl border text-sm
                    <#if message.type = 'error'>bg-red-50 border-red-200 text-red-700
                    <#elseif message.type = 'success'>bg-emerald-50 border-emerald-200 text-emerald-700
                    <#elseif message.type = 'warning'>bg-amber-50 border-amber-200 text-amber-700
                    <#else>bg-sky-50 border-sky-200 text-sky-700</#if>">
                    <#if message.type = 'error'><span class="text-base">✕</span>
                    <#elseif message.type = 'success'><span class="text-base">✓</span>
                    <#elseif message.type = 'warning'><span class="text-base">⚠</span>
                    <#else><span class="text-base">ℹ</span></#if>
                    <span>${kcSanitize(message.summary)?no_esc}</span>
                </div>
            </#if>

            <#nested>

        </div>
    </div>

</div>
</#macro>
