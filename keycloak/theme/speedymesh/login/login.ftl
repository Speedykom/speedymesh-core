<#import "template.ftl" as layout>
<@layout.registrationLayout displayInfo=social.displayInfo displayRequiredFields=(realm.password && social.providers??) displayMessage=false; section>
    <#if section = "header">
        ${msg("doLogIn")}
    <#elseif section = "form">
    <style>
        @keyframes fade-up    { from{opacity:0;transform:translateY(22px)} to{opacity:1;transform:translateY(0)} }
        @keyframes scan-line  { 0%{top:-10%} 100%{top:110%} }

        .login-panel { animation: fade-up .85s cubic-bezier(.22,1,.36,1) both; }

        /* Brand colours come from brand/tokens.css (mounted per deployment).
           Fallback channels keep the page on-brand if that mount is absent. */
        .btn-login {
            background: linear-gradient(135deg,
                rgb(var(--color-primary, 86 160 154)) 0%,
                rgb(var(--color-primary-hover, 61 121 114)) 100%);
            transition: transform .18s, box-shadow .18s;
        }
        .btn-login:hover {
            transform: translateY(-2px);
            box-shadow: 0 10px 28px rgb(var(--color-primary, 86 160 154) / .35);
        }
        .btn-login:active { transform: translateY(0); }

        .input-field {
            transition: border-color .15s, box-shadow .15s;
        }
        .input-field:focus {
            border-color: rgb(var(--color-primary, 86 160 154));
            box-shadow: 0 0 0 3px rgb(var(--color-primary, 86 160 154) / .12);
            outline: none;
        }

        .idp-btn {
            transition: background .15s, box-shadow .15s, transform .15s;
        }
        .idp-btn:hover {
            background: rgb(var(--color-primary-50, 240 249 248));
            box-shadow: 0 4px 14px rgb(var(--color-primary, 86 160 154) / .15);
            transform: translateY(-1px);
        }

        /* Responsive split — show visualization panel at 700 px+ */
        #sm-vis-panel  { display: none; }
        #sm-divider    { display: none; }
        #sm-form-panel { width: 100%; }
        #sm-mobile-logo { display: flex; }

        @media (min-width: 700px) {
            #sm-vis-panel  { display: flex; }
            #sm-divider    { display: block; }
            #sm-form-panel { width: ${properties.formPanelWidth!'580px'}; flex-shrink: 0; }
            #sm-mobile-logo { display: none; }
        }
    </style>

    <div style="min-height:100vh; display:flex; overflow:hidden; background:#fff;">

        <!-- ── LEFT PANEL: Data Visualisation ─────────────────────── -->
        <div id="sm-vis-panel" class="flex-1 relative overflow-hidden" style="background: linear-gradient(145deg, rgb(var(--color-primary-50, 240 249 248)) 0%, #f8fafc 100%)">

            <!-- Particle canvas -->
            <canvas id="sm-canvas" class="absolute inset-0 w-full h-full"></canvas>

            <!-- Dot-grid overlay -->
            <div class="absolute inset-0 pointer-events-none" style="
                background-image: radial-gradient(circle, rgb(var(--color-primary, 86 160 154) / .18) 1px, transparent 1px);
                background-size: 28px 28px;
            "></div>

            <!-- Scan-line shimmer -->
            <div class="absolute inset-x-0 h-24 pointer-events-none" style="
                background: linear-gradient(to bottom, transparent, rgb(var(--color-primary, 86 160 154) / .04), transparent);
                animation: scan-line 9s linear infinite;
            "></div>

        </div>

        <!-- Vertical divider -->
        <div id="sm-divider" style="width:1px; background: linear-gradient(to bottom, transparent, rgb(var(--color-primary, 86 160 154) / .3) 30%, rgb(var(--color-primary, 86 160 154) / .3) 70%, transparent);"></div>

        <!-- ── RIGHT PANEL: Login form ──────────────────────────────── -->
        <div id="sm-form-panel" class="flex items-center justify-center bg-white" style="padding:40px 48px;">
            <div class="login-panel w-full mx-auto" style="max-width:${properties.formCardMaxWidth!'440px'};">

                <!-- Back to home. The default must be the SpeedyMesh home, not "/": Keycloak 25's
                     login-actions URL carries no redirect_uri, so the script below often cannot
                     rewrite it, and "/" on the Keycloak host is Keycloak's own root, which lands
                     on the stock master-realm login (where SpeedyMesh users cannot sign in). -->
                <#assign backHomeHref = "/">
                <#assign homeFrontendUrl = (properties.frontendUrl!"")?trim>
                <#if homeFrontendUrl?starts_with("http")>
                    <#assign backHomeHref = homeFrontendUrl?remove_ending("/") + "/">
                </#if>
                <div style="margin-bottom:24px;">
                    <a id="sm-back-btn" href="${backHomeHref}" style="
                        display:inline-flex; align-items:center; gap:6px;
                        font-size:13px; color:#6b7280; text-decoration:none;
                        transition:color .15s;
                    " onmouseover="this.style.color='rgb(var(--color-primary))'" onmouseout="this.style.color='#6b7280'">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                            <path d="M19 12H5M12 5l-7 7 7 7"/>
                        </svg>
                        ${msg("backToHome")}
                    </a>
                </div>
                <script>
                    (function() {
                        try {
                            var p = new URLSearchParams(window.location.search);
                            var r = p.get('redirect_uri');
                            if (r) {
                                var u = new URL(decodeURIComponent(r));
                                document.getElementById('sm-back-btn').href = u.origin + '/';
                            }
                        } catch(e) {}
                    })();
                </script>

                <!-- Logo -->
                <div style="margin-bottom:32px;">
                    <div class="brand-logo" role="img" aria-label="${realm.displayName!''}"></div>
                </div>

                <!-- Heading -->
                <div class="mb-8">
                    <h2 class="text-2xl font-bold text-gray-900 mb-1">${msg("loginHeading")}</h2>
                    <p class="text-sm text-gray-500">${msg("welcomeText")}</p>
                </div>

                <!-- Inline alerts -->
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

                <!-- Form -->
                <#if realm.password>
                    <form id="kc-form-login" onsubmit="login.disabled = true; return true;" action="${url.loginAction}" method="post" class="space-y-5">

                        <div>
                            <label for="username" class="block text-sm font-medium text-gray-700 mb-1.5">
                                ${msg("username")}
                            </label>
                            <#if usernameEditDisabled??>
                                <input tabindex="1" id="username" name="username"
                                    value="${(login.username!'')}" type="text" disabled
                                    placeholder="${msg("username")}"
                                    class="input-field w-full px-4 py-2.5 border border-gray-200 rounded-xl bg-gray-50 text-gray-400 text-sm" />
                            <#else>
                                <input tabindex="1" id="username" name="username"
                                    value="${(login.username!'')}" type="text" autocomplete="username"
                                    placeholder="${msg("username")}"
                                    class="input-field w-full px-4 py-2.5 border border-gray-200 rounded-xl text-gray-900 placeholder-gray-400 text-sm" />
                            </#if>
                        </div>

                        <div>
                            <label for="password" class="block text-sm font-medium text-gray-700 mb-1.5">
                                ${msg("password")}
                            </label>
                            <div class="relative">
                                <input tabindex="2" id="password" name="password"
                                    type="password" autocomplete="current-password"
                                    placeholder="${msg("password")}"
                                    class="input-field w-full px-4 py-2.5 border border-gray-200 rounded-xl text-gray-900 placeholder-gray-400 text-sm pr-10" />
                                <button type="button" onclick="togglePwd()" class="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                                    <svg id="eye-icon" class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                                        <path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/>
                                        <path stroke-linecap="round" stroke-linejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/>
                                    </svg>
                                </button>
                            </div>
                        </div>

                        <#if realm.resetPasswordAllowed>
                            <#assign resetLangParam = "">
                            <#if realm.internationalizationEnabled && locale??>
                                <#if locale.currentLanguageTag?? && locale.currentLanguageTag?has_content>
                                    <#assign resetLangParam = "?lang=" + locale.currentLanguageTag?lower_case?substring(0,2)>
                                <#elseif locale.current?has_content>
                                    <#assign resetLangParam = "?lang=" + locale.current?lower_case?substring(0,2)>
                                </#if>
                            </#if>
                            <#-- This theme serves every client in the realm, so the link cannot be
                                 built from client.baseUrl: signing in through Superset or ClickHouse
                                 would point it at their host, where /forgot-password does not exist.
                                 frontendUrl comes from theme.properties (FRONTEND_URL); an unset or
                                 unsubstituted value leaves Keycloak's own reset flow in place. -->
                            <#assign resetHref = url.loginResetCredentialsUrl>
                            <#assign frontendUrl = (properties.frontendUrl!"")?trim>
                            <#if frontendUrl?starts_with("http")>
                                <#assign resetHref = frontendUrl?remove_ending("/") + "/forgot-password" + resetLangParam>
                            </#if>
                            <div class="text-right" style="margin-top:-4px;">
                                <a tabindex="5" href="${resetHref}"
                                    class="sm-text-link text-sm text-primary font-medium hover:underline">
                                    ${msg("doForgotPassword")}
                                </a>
                            </div>
                        </#if>

                        <input type="hidden" id="id-hidden-input" name="credentialId"
                            <#if auth.selectedCredential?has_content>value="${auth.selectedCredential}"</#if> />

                        <button tabindex="4" id="kc-login" name="login" type="submit"
                            class="btn-login w-full py-3 rounded-xl font-semibold text-[15px] text-white">
                            ${msg("doLogIn")}
                        </button>
                    </form>
                </#if>

                <!-- Social / Identity providers -->
                <#if realm.password && social.providers??>
                    <div class="mt-7">
                        <div class="flex items-center gap-3 mb-5">
                            <div class="flex-1 h-px bg-gray-200"></div>
                            <span class="text-[11px] font-medium text-gray-400 uppercase tracking-wider">${msg("identity-provider-login-label")}</span>
                            <div class="flex-1 h-px bg-gray-200"></div>
                        </div>
                        <div class="flex flex-col gap-3">
                            <#list social.providers as p>
                                <a href="${p.loginUrl}" id="zocial-${p.alias}"
                                    class="idp-btn flex items-center justify-center gap-3 w-full px-4 py-2.5 border border-gray-200 rounded-xl text-sm font-medium text-gray-700 bg-white">
                                    <span>${p.displayName}</span>
                                </a>
                            </#list>
                        </div>
                    </div>
                </#if>

                <!-- Registration -->
                <#if realm.password && realm.registrationAllowed && !registrationDisabled??>
                    <p class="mt-8 text-center text-sm text-gray-500">
                        ${msg("noAccount")}
                        <a tabindex="6" href="${url.registrationUrl}"
                            class="text-primary hover:text-primary-hover font-semibold ml-1">
                            ${msg("doRegister")}
                        </a>
                    </p>
                </#if>

                <!-- Footer is opt-in per brand (theme.properties showLoginFooter) —
                     speedymesh stays exactly as it was; only brands that turn it on
                     get SpeedyMesh attribution, partner attribution, and Terms/Privacy,
                     all in a single row like the app footer -->
                <#if (properties.showLoginFooter!"false") == "true">
                <div class="mt-12 pt-8 border-t border-gray-100 flex items-center justify-between flex-wrap gap-y-3 text-[11px] text-gray-400">
                    <#if (properties.poweredBySpeedyMesh!"false") == "true">
                        <div class="flex items-center gap-1.5 shrink-0">
                            <span>${msg("footerPoweredBy")}</span>
                            <img src="${url.resourcesPath}/speedymesh-logo.png" alt="SpeedyMesh" style="height:13px; width:auto;" />
                        </div>
                    <#else>
                        <div></div>
                    </#if>

                    <#-- Partner logo is per-brand (theme.properties footerPartnerLogo):
                         the file lives in this theme's resources and the brand that
                         owns the partnership names it. Empty means no partner logo,
                         so a brand can turn the footer on without inheriting
                         another deployment's partner. -->
                    <#assign footerPartnerLogo = (properties.footerPartnerLogo!"")?trim>
                    <#if footerPartnerLogo?has_content>
                        <div class="shrink-0">
                            <img src="${url.resourcesPath}/${footerPartnerLogo}"
                                alt="${msg("footerPartnerAlt")}"
                                style="height:auto; width:170px; opacity:.9;" />
                        </div>
                    <#else>
                        <div></div>
                    </#if>

                    <#assign footerFrontendUrl = (properties.frontendUrl!"")?trim>
                    <#if footerFrontendUrl?starts_with("http")>
                        <div class="flex gap-3 shrink-0">
                            <a href="${footerFrontendUrl?remove_ending("/")}/footer/terms-of-service" class="hover:text-gray-600">${msg("footerTermsLink")}</a>
                            <a href="${footerFrontendUrl?remove_ending("/")}/footer/privacy" class="hover:text-gray-600">${msg("footerPrivacyLink")}</a>
                        </div>
                    <#else>
                        <div></div>
                    </#if>
                </div>
                </#if>

            </div>
        </div>
    </div>

    <script>
        // Password toggle
        function togglePwd() {
            var inp = document.getElementById('password');
            var ico = document.getElementById('eye-icon');
            if (inp.type === 'password') {
                inp.type = 'text';
                ico.innerHTML = '<path stroke-linecap="round" stroke-linejoin="round" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21"/>';
            } else {
                inp.type = 'password';
                ico.innerHTML = '<path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path stroke-linecap="round" stroke-linejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/>';
            }
        }

        // Canvas particle network — defer until layout is complete
        window.addEventListener('load', function() {
            var canvas = document.getElementById('sm-canvas');
            if (!canvas) return;
            var ctx = canvas.getContext('2d');
            var particles = [];
            var raf;

            // Canvas takes resolved colour strings only — CSS variables are not
            // resolved here — so read the brand channels off the document.
            var BRAND = (getComputedStyle(document.documentElement)
                .getPropertyValue('--color-primary') || '86 160 154')
                .trim().replace(/\s+/g, ',');
            function brand(alpha) { return 'rgba(' + BRAND + ',' + alpha + ')'; }

            function resize() {
                canvas.width  = canvas.offsetWidth  || canvas.parentElement.offsetWidth;
                canvas.height = canvas.offsetHeight || canvas.parentElement.offsetHeight;
                // repopulate on resize so particles fill the new area
                if (particles.length === 0) init();
            }

            function init() {
                particles = [];
                for (var i = 0; i < 70; i++) {
                    particles.push({
                        x:  Math.random() * canvas.width,
                        y:  Math.random() * canvas.height,
                        vx: (Math.random() - .5) * .4,
                        vy: (Math.random() - .5) * .4,
                        r:  Math.random() * 2 + .8
                    });
                }
            }

            resize();
            window.addEventListener('resize', resize);

            function draw() {
                ctx.clearRect(0, 0, canvas.width, canvas.height);
                for (var i = 0; i < particles.length; i++) {
                    for (var j = i + 1; j < particles.length; j++) {
                        var dx = particles[i].x - particles[j].x;
                        var dy = particles[i].y - particles[j].y;
                        var d  = Math.sqrt(dx*dx + dy*dy);
                        if (d < 130) {
                            ctx.beginPath();
                            ctx.moveTo(particles[i].x, particles[i].y);
                            ctx.lineTo(particles[j].x, particles[j].y);
                            ctx.strokeStyle = brand(.18 * (1 - d/130));
                            ctx.lineWidth = 1;
                            ctx.stroke();
                        }
                    }
                }
                particles.forEach(function(p) {
                    // glow halo
                    var g = ctx.createRadialGradient(p.x,p.y,0,p.x,p.y,p.r*5);
                    g.addColorStop(0, brand(.18));
                    g.addColorStop(1, brand(0));
                    ctx.beginPath();
                    ctx.arc(p.x, p.y, p.r*5, 0, Math.PI*2);
                    ctx.fillStyle = g;
                    ctx.fill();
                    // solid core
                    ctx.beginPath();
                    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
                    ctx.fillStyle = brand(.75);
                    ctx.fill();
                    p.x += p.vx; p.y += p.vy;
                    if (p.x < 0 || p.x > canvas.width)  p.vx *= -1;
                    if (p.y < 0 || p.y > canvas.height) p.vy *= -1;
                });
                raf = requestAnimationFrame(draw);
            }
            draw();
        });
    </script>
    <#elseif section = "info">
    </#if>
</@layout.registrationLayout>
