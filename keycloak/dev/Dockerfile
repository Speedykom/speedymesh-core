FROM python:3.15.2-slim-bookworm@sha256:498829c717b1e59fc42f0e7865eafe4e04ca0f70a3769d4ae70ba218df54507c AS policies
WORKDIR /policies
COPY custom-policies/*.js ./
COPY custom-policies/META-INF/keycloak-scripts.json ./META-INF/
RUN python -m zipfile -c /policy.jar META-INF *.js

FROM quay.io/keycloak/keycloak:26.8.3@sha256:d4b6ba7b426d96b94d4b47d631d6eaa435c86a4857785491522aec92c51bc222
ENV KC_FEATURES=token-exchange,account-api,admin-fine-grained-authz:v1,scripts \
    KC_DB=postgres \
    KC_HEALTH_ENABLED=true
COPY --from=policies --chown=keycloak:keycloak /policy.jar /opt/keycloak/providers/policy.jar
RUN /opt/keycloak/bin/kc.sh build
