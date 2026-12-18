FROM python:3.11.18-slim-bookworm@sha256:ef56ae98435cc40d8a27020b0b32a9941515acd5840f0fba34858bb34dd362d1 AS policies
WORKDIR /policies
COPY custom-policies/*.js ./
COPY custom-policies/META-INF/keycloak-scripts.json ./META-INF/
RUN python -m zipfile -c /policy.jar META-INF *.js

FROM quay.io/keycloak/keycloak:26.4.7@sha256:9409c59bdfb65dbffa20b11e6f18b8abb9281d480c7ca402f51ed3d5977e6007
ENV KC_FEATURES=token-exchange,account-api,admin-fine-grained-authz:v1,scripts \
    KC_DB=postgres \
    KC_HEALTH_ENABLED=true
COPY --from=policies --chown=keycloak:keycloak /policy.jar /opt/keycloak/providers/policy.jar
RUN /opt/keycloak/bin/kc.sh build
