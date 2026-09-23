FROM docker.io/redhat/ubi9 AS ubi-micro-build
RUN mkdir -p /mnt/rootfs
RUN dnf install --installroot /mnt/rootfs curl --releasever 9 --setopt install_weak_deps=false --nodocs -y && \
    dnf --installroot /mnt/rootfs clean all && \
    rpm --root /mnt/rootfs -e --nodeps setup

# Every login theme carries its own brand. The deployment themes
# have parent=speedymesh, and Keycloak resolves a resource in the selected
# theme before its parent, so the realm's loginTheme (KEYCLOAK_LOGIN_THEME)
# selects the configured theme.
# The runtime mounts the checkout's themes and the selected
# brand the way servers used to, for live editing.
FROM ubi-micro-build AS themes
COPY theme/ /src/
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

FROM quay.io/keycloak/keycloak:25.0.5 AS builder
# Set environment variables for Keycloak configuration
ARG KC_DB=postgres
ARG KC_HEALTH_ENABLED=true
ARG KC_METRICS_ENABLED=true
ARG KC_FEATURES=""
ENV KC_DB=${KC_DB} \
    KC_HEALTH_ENABLED=${KC_HEALTH_ENABLED} \
    KC_METRICS_ENABLED=${KC_METRICS_ENABLED} \
    KC_FEATURES=${KC_FEATURES}
# Providers go in before `kc.sh build`, so the build includes them.
COPY custom-policies/ /opt/keycloak/providers/
RUN /opt/keycloak/bin/kc.sh build

FROM quay.io/keycloak/keycloak:25.0.5
COPY --from=ubi-micro-build /mnt/rootfs /
COPY --from=builder --chown=keycloak:keycloak /opt/keycloak/ /opt/keycloak/
COPY --from=themes --chown=keycloak:keycloak /themes/ /opt/keycloak/themes/
# Imported by `--import-realm`; ${...} placeholders in it
# are resolved from the environment at import time.
COPY --chown=keycloak:keycloak realm/realm.json /opt/keycloak/data/import/realm.json
