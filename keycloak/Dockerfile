FROM docker.io/redhat/ubi9 AS ubi-micro-build
RUN mkdir -p /mnt/rootfs
RUN dnf install --installroot /mnt/rootfs curl --releasever 9 --setopt install_weak_deps=false --nodocs -y && \
    dnf --installroot /mnt/rootfs clean all && \
    rpm --root /mnt/rootfs -e --nodeps setup

# Compile the login theme's Tailwind utilities at image build time so the
# templates can drop the cdn.tailwindcss.com script entirely. The generated
# css lives under theme/ and is copied into the image by the `themes` stage
# below; it is also committed to the repo so live-edit (source) mode keeps
# its styles. Keep the generated CSS in sync with the input stylesheet.
FROM node:20.20.2 AS tailwind
WORKDIR /src
COPY theme/ /src/theme/
COPY tailwind.config.js /src/tailwind.config.js
RUN npx tailwindcss@3.4.17 -i theme/speedymesh/login/resources/css/login-tailwind.input.css -o theme/speedymesh/login/resources/css/login-tailwind.css --minify

# Every login theme carries its own brand. The deployment themes
# have parent=speedymesh, and Keycloak resolves a resource in the selected
# theme before its parent, so the realm's loginTheme (KEYCLOAK_LOGIN_THEME)
# selects the configured theme.
# The runtime mounts the checkout's themes and the selected
# brand the way servers used to, for live editing.
FROM ubi-micro-build AS themes
COPY theme/ /src/
COPY --from=tailwind /src/theme/speedymesh/login/resources/css/login-tailwind.css /src/speedymesh/login/resources/css/login-tailwind.css
RUN set -eu; \
    mkdir /themes; \
    for dir in /src/*/; do \
      name="$(basename "$dir")"; \
      [ "$name" = brands ] || cp -a "$dir" "/themes/$name"; \
    done; \
    for dir in /src/brands/*/; do \
      [ -d "$dir" ] || continue; \
      name="$(basename "$dir")"; \
      if [ ! -f "/themes/$name/login/theme.properties" ]; then \
        echo "brand $name has no login theme at keycloak/theme/$name/login" >&2; exit 1; \
      fi; \
      rm -rf "/themes/$name/login/resources/brand"; \
      mkdir -p "/themes/$name/login/resources"; \
      cp -a "$dir" "/themes/$name/login/resources/brand"; \
    done

# Puts the user's group (team) IDs in the token's `groups` claim; the built-in mapper only gives names.
FROM docker.io/library/maven:3.10.2-eclipse-temurin-27@sha256:f290c21ed5f807f94c4d9cb4bfd7d73fa2be3b3905ee508130352935eea0e23f AS group-mapper
WORKDIR /src
COPY custom-group-mapper/pom.xml ./
COPY custom-group-mapper/src ./src
RUN mvn -q -B package -DskipTests

FROM docker.io/library/maven:3.10.2-eclipse-temurin-27@sha256:f290c21ed5f807f94c4d9cb4bfd7d73fa2be3b3905ee508130352935eea0e23f AS policies
WORKDIR /policies
COPY custom-policies/META-INF/ ./META-INF/
COPY custom-policies/*.js ./
RUN test -s META-INF/keycloak-scripts.json && \
    set -- *.js && test -f "$1" && \
    jar cMf policy.jar META-INF/ *.js

# :v1 keeps backend impersonation working; scripts loads policy.jar.
# Keycloak runtime configuration.
FROM quay.io/keycloak/keycloak:26.8.4-2@sha256:d6fa62cdbf02f731d58ecc23d26dc90d3696a7bd839d6452189ad19b454bb165 AS keycloak-base
ENV KC_FEATURES=token-exchange,account-api,admin-fine-grained-authz:v1,scripts

FROM keycloak-base AS builder
ARG KC_DB=postgres
ARG KC_HEALTH_ENABLED=true
ARG KC_METRICS_ENABLED=true
ENV KC_DB=${KC_DB} \
    KC_HEALTH_ENABLED=${KC_HEALTH_ENABLED} \
    KC_METRICS_ENABLED=${KC_METRICS_ENABLED}
# Providers go in before `kc.sh build`, so the build includes them.
COPY --from=policies /policies/policy.jar /opt/keycloak/providers/
COPY --from=group-mapper /src/target/custom-group-mapper-1.0.jar /opt/keycloak/providers/
RUN /opt/keycloak/bin/kc.sh build

FROM keycloak-base
COPY --from=ubi-micro-build /mnt/rootfs /
COPY --from=builder --chown=keycloak:keycloak /opt/keycloak/ /opt/keycloak/
COPY --from=themes --chown=keycloak:keycloak /themes/ /opt/keycloak/themes/
# Imported by `--import-realm`; ${...} placeholders in it
# are resolved from the environment at import time.
COPY --chown=keycloak:keycloak realm/realm.json /opt/keycloak/data/import/realm.json
