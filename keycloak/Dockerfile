FROM docker.io/redhat/ubi9 AS ubi-micro-build
RUN mkdir -p /mnt/rootfs
RUN dnf install --installroot /mnt/rootfs curl --releasever 9 --setopt install_weak_deps=false --nodocs -y && \
    dnf --installroot /mnt/rootfs clean all && \
    rpm --root /mnt/rootfs -e --nodeps setup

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
RUN /opt/keycloak/bin/kc.sh build

FROM quay.io/keycloak/keycloak:25.0.5
COPY --from=ubi-micro-build /mnt/rootfs /
COPY --from=builder --chown=keycloak:keycloak /opt/keycloak/ /opt/keycloak/
